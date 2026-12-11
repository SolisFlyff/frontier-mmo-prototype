# DuckDNS HTTPS 배포

VM 저장소 루트의 start_all_https.bat을 실행하면 Frontier의 8090 서버와 Caddy를 시작합니다. Caddy는 공개 80·443 포트를 사용하고 8090은 VM 루프백에 유지합니다. 기존 SQL 설정 파일과 C:\Caddy\caddy.exe가 필요합니다.

- 서버는 dist에 빌드 결과가 있으면 우선 사용하고, 현재 정적 프로젝트는 저장소의 index.html과 웹 애셋을 제공합니다.
- Caddy는 m-game.duckdns.org의 웹 요청, 저장 API, WebSocket 업그레이드를 같은 HTTPS 주소에서 중계합니다.
- DuckDNS A 레코드는 VM의 공인 IPv4를 가리켜야 합니다. Caddy가 공개 인증서를 발급받으려면 VM과 상위 네트워크에서 TCP 80·443으로 들어오는 연결을 허용해야 합니다.
- 기존 API 전용 서버가 실행 중이면 해당 Frontier 프로세스를 한 번 종료한 후 새 실행기를 시작합니다.
- 게임 서버는 /health에서 web이 true인 JSON을 반환합니다. 최종 HTTPS 검사는 curl.exe -I https://m-game.duckdns.org/로 수행합니다.
