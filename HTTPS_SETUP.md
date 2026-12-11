# Frontier HTTPS 운영
공개 주소는 https://solisflyff.github.io/frontier-mmo-prototype/ 입니다. GitHub Pages가 TLS 인증서를 관리합니다. 저장소 Pages 설정의 Custom domain은 비워 둡니다.

PWA와 자체 호스팅용 저장 API는 프로젝트 경로를 기준으로 해석합니다. GitHub Pages에서는 브라우저 저장을 사용합니다. 대용량 Git LFS 모델은 GitHub HTTPS 미디어 주소에서 가져옵니다.

Windows에서 setup_https_ssl.bat을 실행하면 공식 주소의 HTTPS 응답을 검사합니다. 이전 도메인의 브라우저 저장은 자동으로 이전되지 않습니다.
