# Frontier HTTPS 운영

공개 사이트의 `m-game.kro.kr`은 GitHub Pages에서 서비스합니다. 연결 대상은 `solisflyff.github.io`이며, 저장소의 `CNAME`은 현재 도메인을 유지합니다. 인증서 발급·갱신과 HTTP 리다이렉트는 GitHub Pages가 처리합니다.

1. 저장소의 **Settings → Pages**에서 Custom domain과 DNS 확인 상태를 확인합니다.
2. Windows에서 `setup_https_ssl.bat`을 실행합니다. 도메인의 인증서가 유효하고 관리 권한이 있는 GitHub CLI가 로그인되어 있으면 **Enforce HTTPS**를 적용합니다. 그 외에는 설정 페이지를 엽니다. 인증서 발급이 끝난 뒤 해당 옵션을 활성화합니다.
3. `curl.exe -I https://m-game.kro.kr/`로 정상 응답을 확인하고 `curl.exe -I http://m-game.kro.kr/` 응답의 `Location`이 HTTPS인지 확인합니다.

기존 HTTP와 HTTPS는 별도 브라우저 저장소를 사용합니다. HTTP에서만 저장한 캐릭터는 HTTPS로 자동 이전되지 않습니다.

## Windows에서 직접 호스팅하는 경우

DNS를 Windows 서버로 이전하는 배포에서 Caddy가 인증서와 리다이렉트를 맡을 수 있습니다. 아래 예시의 8080은 기존 게임 서버의 실제 로컬 포트에 맞춥니다.

```caddyfile
m-game.kro.kr {
    reverse_proxy 127.0.0.1:8080
}
```

관리자 PowerShell에서 공개 인바운드 포트를 열고 Caddy를 시작합니다. GitHub Pages 배포에서는 이 명령이 필요하지 않습니다.

```powershell
New-NetFirewallRule -DisplayName "Frontier HTTP and HTTPS" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 80,443
caddy validate --config Caddyfile
caddy run --config Caddyfile
```
