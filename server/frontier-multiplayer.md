# Frontier 멀티플레이 운영

현재 브릿지 실행 명령인 npm start는 기존 4Story TCP 용도로 유지합니다. Frontier 저장 API와 실시간 월드는 저장소 루트의 start_game_server.bat으로 시작합니다.

1. SQL Server에서 FrontierMMO 데이터베이스를 준비합니다. 기본값은 로컬 Windows 통합 인증입니다. SQL 인증을 사용할 때는 전용 SQL 로그인에 이 데이터베이스에 대한 연결, 최초 테이블 생성과 dbo 스키마 변경, 이후 FrontierMMO 테이블의 SELECT·INSERT·UPDATE·DELETE 권한을 부여합니다. Windows 인증은 실행 계정에 같은 데이터베이스 권한을 부여합니다. TCP 포트 또는 SQL_INSTANCE는 SQL 인증 구성에 맞춥니다.
2. server/frontier-server.env.example을 %LOCALAPPDATA%\Frontier\frontier-server.env로 복사하고 로그인과 설정을 입력합니다. 배치 파일은 패키지를 설치하고 SQL 연결을 검사한 뒤 필요한 계정·캐릭터 테이블을 생성합니다. DB 파일과 자격 증명은 저장소 밖에 둡니다.
3. 공개 배포에서는 유효한 인증서를 사용하는 HTTPS 프록시에서 /api/player/*와 /world WebSocket 업그레이드를 127.0.0.1:8090에 전달합니다. 프록시 없이 구동한다면 FRONTIER_TLS_CERT와 FRONTIER_TLS_KEY로 PEM 파일을 지정합니다. backend-config.js의 backendOrigin에 공개 HTTPS 주소를 지정하고 Pages를 재배포합니다. /health가 200을 반환하는지 확인합니다. 접속 주소의 브라우저 Origin을 FRONTIER_ORIGINS에 포함합니다.

브라우저별 게스트 키로 캐릭터를 구분합니다. SQL은 키의 해시와 레벨 및 전체 캐릭터 저장 데이터를 보관합니다. 브라우저 데이터를 지우면 해당 게스트 키를 잃습니다. DB나 월드 서버에 연결할 수 없으면 로컬 저장과 플레이를 계속합니다. 공개 백엔드 주소를 설정하기 전에는 GitHub Pages에서 오프라인 모드로 실행됩니다.

실시간 월드는 플레이어 외형, 이동, 모션, 채팅을 중계합니다. 몬스터 체력, 전리품, 캐릭터 성장 계산은 플레이어별 클라이언트에서 처리하는 프로토타입 구조입니다.

## FrontierMMO 계정과 캐릭터

- 최초 시작 때 SQL 로그인 또는 Windows 실행 계정에 FrontierMMO 데이터베이스 생성 권한이 있으면 자동 생성합니다. 운영 계정에 생성 권한이 없으면 관리자가 setup_mssql.sql을 먼저 실행합니다. 초기화 이후 애플리케이션은 지정한 DB만 사용합니다.
- 비밀 설정은 server/.env 또는 %LOCALAPPDATA%\Frontier\frontier-server.env에 둡니다. server/frontier-server.env.example을 기준으로 SQL_DATABASE=FrontierMMO, Windows 통합 인증 또는 SQL 인증을 설정합니다.
- 타이틀에서 계정을 만들거나 로그인하면 같은 계정의 캐릭터 목록을 다른 기기에서도 불러올 수 있습니다. 닉네임은 캐릭터 표시용입니다. 게스트는 브라우저별로 유지되며, 이전 Frontier DB의 게스트 저장은 그 브라우저가 처음 불러올 때 이전됩니다.
- /api/account/register, /api/account/login, /api/account/logout과 /api/character/create, /api/character/load, /api/character/save를 사용합니다. 등록과 로그인은 비밀번호를 검증하고 30일 세션을 발급합니다. 각 세션은 해당 계정만 읽고 쓸 수 있습니다.
- Accounts, Characters, Inventory, Quests, Guilds는 캐릭터 저장과 같은 트랜잭션에서 갱신됩니다. 전체 장착 외형과 보상 이력은 Characters의 저장 스냅샷에도 보관됩니다.

## SQL 장애 시 동작

기본 접속 설정은 server/db_config.json의 trustedConnection: true이며, 현재 Windows 실행 계정으로 로컬 SQL Server에 연결합니다. TCP SQL 인증은 trustedConnection을 false로 바꾸고 host, port, user를 지정합니다. 비밀번호는 SQL_PASSWORD 환경 변수 또는 커밋하지 않는 환경 파일에 둡니다. 기존 SQL 환경 변수는 JSON 값보다 우선합니다.

웹 서버와 WebSocket이 먼저 시작되고 SQL은 백그라운드에서 연결을 재시도합니다. SQL 대기 중에도 접속과 채팅을 사용할 수 있고, 캐릭터는 같은 브라우저의 localStorage에 계속 저장됩니다. 신규 로그인, 계정 생성, 다른 기기의 이어하기에는 SQL 연결이 필요합니다. 공개 /health의 database 값은 ready 또는 waiting입니다.
