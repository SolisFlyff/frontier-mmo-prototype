# Frontier 멀티플레이 운영

현재 브릿지 실행 명령인 npm start는 기존 4Story TCP 용도로 유지합니다. Frontier 저장 API와 실시간 월드는 저장소 루트의 start_game_server.bat으로 시작합니다.

1. SQL Server에서 Frontier 데이터베이스를 준비합니다. 기본값은 로컬 Windows 통합 인증입니다. SQL 인증을 사용할 때는 전용 SQL 로그인에 이 데이터베이스에 대한 연결, 최초 테이블 생성과 dbo 스키마 변경, 이후 dbo.FrontierGuestCharacters의 SELECT·INSERT·UPDATE 권한을 부여합니다. Windows 인증은 실행 계정에 같은 데이터베이스 권한을 부여합니다. TCP 포트 또는 SQL_INSTANCE는 SQL 인증 구성에 맞춥니다.
2. server/frontier-server.env.example을 %LOCALAPPDATA%\Frontier\frontier-server.env로 복사하고 로그인과 설정을 입력합니다. 배치 파일은 패키지를 설치하고 SQL 연결을 검사한 뒤 게스트 캐릭터 테이블을 생성합니다. DB 파일과 자격 증명은 저장소 밖에 둡니다.
3. 공개 배포에서는 유효한 인증서를 사용하는 HTTPS 프록시에서 /api/player/*와 /world WebSocket 업그레이드를 127.0.0.1:8090에 전달합니다. 프록시 없이 구동한다면 FRONTIER_TLS_CERT와 FRONTIER_TLS_KEY로 PEM 파일을 지정합니다. backend-config.js의 backendOrigin에 공개 HTTPS 주소를 지정하고 Pages를 재배포합니다. /health가 200을 반환하는지 확인합니다. 접속 주소의 브라우저 Origin을 FRONTIER_ORIGINS에 포함합니다.

브라우저별 게스트 키로 캐릭터를 구분합니다. SQL은 키의 해시와 레벨 및 전체 캐릭터 저장 데이터를 보관합니다. 브라우저 데이터를 지우면 해당 게스트 키를 잃습니다. DB나 월드 서버에 연결할 수 없으면 로컬 저장과 플레이를 계속합니다. 공개 백엔드 주소를 설정하기 전에는 GitHub Pages에서 오프라인 모드로 실행됩니다.

실시간 월드는 플레이어 외형, 이동, 모션, 채팅을 중계합니다. 몬스터 체력, 전리품, 캐릭터 성장 계산은 플레이어별 클라이언트에서 처리하는 프로토타입 구조입니다.
