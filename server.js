const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY || '';
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514';

function send(res, status, data, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...headers
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error('요청 본문이 너무 큽니다.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { reject(new Error('JSON 요청만 지원합니다.')); }
    });
    req.on('error', reject);
  });
}

function stripCodeFence(text) {
  const cleaned = String(text || '').trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  return first >= 0 && last > first ? cleaned.slice(first, last + 1) : cleaned;
}

async function callClaude(payload) {
  if (!ANTHROPIC_API_KEY) {
    const err = new Error('서버 환경변수 ANTHROPIC_API_KEY가 설정되어 있지 않습니다.');
    err.status = 503;
    throw err;
  }
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({ model: ANTHROPIC_MODEL, ...payload })
  });
  if (!response.ok) {
    let message = `Anthropic API 오류(${response.status})`;
    try {
      const data = await response.json();
      message = data?.error?.message || data?.error?.type || message;
    } catch {}
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }
  const data = await response.json();
  const raw = Array.isArray(data.content) ? data.content.map(block => block.text || '').join('') : '';
  return JSON.parse(stripCodeFence(raw));
}

function decodeXml(text) {
  return String(text || '')
    .replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function normalizeDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

async function fetchGoogleNews(companyName) {
  try {
    const query = encodeURIComponent(`${companyName} 최근 이슈 OR AI OR DX OR HRD`);
    const url = `https://news.google.com/rss/search?q=${query}&hl=ko&gl=KR&ceid=KR:ko`;
    const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 proposal-insight' } });
    if (!response.ok) return [];
    const xml = await response.text();
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map(match => {
      const item = match[1];
      const title = decodeXml((item.match(/<title>([\s\S]*?)<\/title>/) || [])[1]);
      const link = decodeXml((item.match(/<link>([\s\S]*?)<\/link>/) || [])[1]);
      const pubDate = decodeXml((item.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1]);
      const sourceMatch = item.match(/<source[^>]*url="([^"]*)"[^>]*>([\s\S]*?)<\/source>/);
      return {
        title,
        date: normalizeDate(pubDate),
        source: sourceMatch ? decodeXml(sourceMatch[2]) : 'Google News',
        url: link
      };
    }).filter(item => item.title && item.url);
  } catch {
    return [];
  }
}

function fallbackInsight(companyName, news) {
  const hasNews = news.length > 0;
  return {
    companyName,
    summary: hasNews
      ? `${companyName} 관련 확인 가능한 최근 자료 ${news.length}건을 기준으로 영업 사전 검토가 필요합니다. 구체 내용은 기사 원문 확인 후 제안 관점으로 해석해야 합니다.`
      : '확인 가능한 최근 자료가 부족합니다.',
    news,
    businessTrends: hasNews ? ['최근 기사 제목과 원문을 기준으로 사업 변화, 투자, 제휴, 규제 이슈를 우선 확인', '출처가 확인된 내용만 제안 배경에 반영'] : [],
    hrdImplications: hasNews ? ['제안 관점: DX/AI 활용 수준과 직무별 교육 니즈를 사전 질문으로 확인', '제안 관점: 기사에 언급된 변화와 연결되는 업무 산출물 중심 교육 구성'] : [],
    proposalPoints: hasNews ? ['확인된 이슈를 교육 필요성의 배경 자료로만 사용', '고객사 내부 상황은 미팅에서 재확인 후 제안서 본문 반영'] : [],
    salesTalkTrack: hasNews ? ['최근 공개된 이슈를 보니 관련 업무 변화가 있을 수 있어, 현업에서 가장 부담이 큰 반복 업무부터 확인하고 싶습니다.', '확인된 변화와 교육 산출물을 연결해 바로 적용 가능한 형태로 설계하겠습니다.'] : [],
    risks: hasNews ? ['기사 기반 정보는 공개 자료이므로 고객사 내부 현황으로 단정하지 않기', '확인되지 않은 수치, 전략, 조직 이슈는 제안서에 사실처럼 쓰지 않기'] : ['확인 가능한 최근 자료가 부족합니다.']
  };
}

async function createInsight(companyName) {
  const news = await fetchGoogleNews(companyName);
  if (!news.length) return fallbackInsight(companyName, news);
  if (!ANTHROPIC_API_KEY) return fallbackInsight(companyName, news);
  const payload = {
    max_tokens: 2500,
    system: '너는 B2B 교육 영업 리서치 어시스턴트다. 제공된 검색 결과에 근거한 내용만 요약한다. 근거가 부족하면 "확인 가능한 최근 자료가 부족합니다"라고 쓴다. 추정은 반드시 "제안 관점" 또는 "추정"이라고 표시한다. JSON만 반환한다.',
    messages: [{
      role: 'user',
      content: `고객사명: ${companyName}\n검색 결과 JSON:\n${JSON.stringify(news, null, 2)}\n\n다음 JSON 구조로만 반환:\n{"companyName":"","summary":"","news":[{"title":"","date":"","source":"","url":""}],"businessTrends":[],"hrdImplications":[],"proposalPoints":[],"salesTalkTrack":[],"risks":[]}`
    }]
  };
  const insight = await callClaude(payload);
  return { ...fallbackInsight(companyName, news), ...insight, companyName, news };
}

function serveStatic(req, res) {
  const reqUrl = new URL(req.url, `http://localhost:${PORT}`);
  const file = reqUrl.pathname === '/' ? 'index_compact_6.html' : reqUrl.pathname.replace(/^\/+/, '');
  const target = path.join(__dirname, file);
  if (!target.startsWith(__dirname) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': target.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 200, {});
  const reqUrl = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (req.method === 'POST' && reqUrl.pathname === '/api/generate-proposal') {
      const payload = await readBody(req);
      return send(res, 200, await callClaude(payload));
    }
    if (req.method === 'POST' && reqUrl.pathname === '/api/company-insight') {
      const { companyName } = await readBody(req);
      if (!String(companyName || '').trim()) return send(res, 400, { message: '고객사명을 입력해주세요.' });
      return send(res, 200, await createInsight(String(companyName).trim()));
    }
    return serveStatic(req, res);
  } catch (err) {
    return send(res, err.status || 500, { message: err.message || '서버 오류가 발생했습니다.' });
  }
});

server.listen(PORT, HOST, () => {
  const displayHost = HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log(`Proposal app: http://${displayHost}:${PORT}`);
});
