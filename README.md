# 멀티캠퍼스 제안서 생성기

그룹원에게는 배포된 웹 주소 하나만 공유하면 됩니다. API 키는 브라우저나 GitHub에 넣지 않고, Render 환경변수에만 저장합니다.

## 로컬 실행

```bash
npm start
```

브라우저에서 아래 주소를 엽니다.

```text
http://localhost:8787/
```

AI 기반 제안서 생성과 고객사 인사이트를 쓰려면 실행 환경에 `ANTHROPIC_API_KEY`가 필요합니다.

```bash
ANTHROPIC_API_KEY=실제_API_키 npm start
```

## GitHub에 올릴 파일

아래 파일을 그대로 올립니다.

- `index_compact_6.html`
- `server.js`
- `package.json`
- `render.yaml`
- `.gitignore`
- `.env.example`
- `README.md`

아래 파일은 절대 올리지 않습니다.

- `.env`
- 실제 API 키가 적힌 파일

## Render 배포 방법

1. GitHub에 이 폴더를 새 repository로 올립니다.
2. Render에 로그인합니다.
3. `New` → `Web Service`를 선택합니다.
4. GitHub repository를 연결합니다.
5. 설정값은 아래처럼 둡니다.

```text
Runtime: Node
Build Command: npm install
Start Command: npm start
```

6. Environment Variables에 아래 값을 추가합니다.

```text
ANTHROPIC_API_KEY = 실제 Anthropic API 키
ANTHROPIC_MODEL = claude-sonnet-4-20250514
```

7. Deploy를 누릅니다.
8. 배포가 끝나면 Render가 보여주는 URL을 그룹원에게 공유합니다.

```text
https://your-service-name.onrender.com/
```

## 그룹원 안내 문구

아래 링크로 접속해서 사용하면 됩니다. 별도 설치나 API 키 입력은 필요 없습니다.

```text
배포된 Render URL
```
