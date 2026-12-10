# 4Story 서버와 Frontier 연동

## Windows SQL Server

| 역할 | 데이터베이스 | ODBC 사용자 DSN |
|---|---|---|
| 로그인 계정, 그룹, 접속 경로, 운영 관리 | TGlobal_gsp | TGLOBAL_GSP |
| 캐릭터, 전투 차트, 아이템, 맵 및 스폰 | TGame_gsp | TGAME_GSP |

이번 설치는 로컬 SQL Server 인스턴스 .\SQLEXPRESS와 Windows 통합 인증을 사용한다. ODBC Driver 17 for SQL Server의 사용자 DSN 두 개를 설정했다. 네이티브 실행 파일은 x86이며 시작 계정의 사용자 DSN과 Windows 권한을 사용한다. 계정 테이블은 TGlobal_gsp.dbo.TACCOUNT_PW에 있으므로 별도의 TACCOUNT 데이터베이스가 필요 없다.

Database\DB_RAGEZONE의 백업 두 개를 복원하고 Database\migrations의 001~022를 적용했다. TGlobal_gsp.dbo._SchemaMigrations에 적용 이력을 남겼다. 001은 로컬 테스트 계정에 임의 비밀번호를 사용했고 002는 주소를 127.0.0.1로 지정하고 DSN에서 통합 인증을 쓰도록 DB 자격 증명 필드를 비웠다. 배포본의 마이그레이션 파일은 원본인 상태다.

output\server_db_data.json은 TGame_gsp의 몬스터, 속성, 드롭 아이템, 스킬, 아이템 및 스폰 관련 공개 게임 차트 열 개를 담는다. tables 아래 각 항목에 원본 테이블명, rows, count가 있다. SQL decimal 값은 정밀도를 보존하기 위해 문자열로 저장한다.

## 네이티브 실행 파일

| 프로세스 | 배포 포트 | INI 섹션과 키 |
|---|---:|---|
| TLoginSvr | 4816/TCP | TLoginConfig · DSN, DBUser, DBPasswd, Port, ServerID. UDP 로깅 빌드는 LogIP, LogPort를 추가로 읽는다. |
| TWorldSvr | 3816/TCP | TWorldConfig · DSN, DBUser, DBPasswd, WorldPort, GroupID, ServerID |
| TMapSvr | 5816/TCP | TMapConfig · GameDSN, DBUser, GamePasswd, WorldIP, WorldPort, GamePort, GroupID, ServerID, LogIP, LogPort |
| TControlSvr | 3616/TCP | TControlConfig · DSN, DBUser, DBPasswd, Port, AutoStart |

네이티브 서버는 작업 디렉터리의 Configurations\T{역할}Svr.ini를 읽는다. 이 네 서비스의 초기화 코드에서 읽는 운영 설정은 INI, 사용자 ODBC DSN 및 TGlobal_gsp의 TSERVER, TIPADDR, TGROUP 토폴로지 데이터다. TWorldSvr 코드 상수는 3815이며 이번 설치는 DB 토폴로지와 일치하도록 3816으로 설정했다. 레거시 TPatchSvr는 레지스트리 기반 별도 서비스이며 DB 행의 포트는 3715다. 저장소 .NET Compose의 Control 3615, Patch 3716은 별도 기본값이다.

Visual Studio 2022 MSBuild에서 Release x86 솔루션 구성과 설치된 Windows SDK 10.0.26100.0을 사용했다. 솔루션 외부의 Lib\Own\TServerSystem\TServerSystem.vcxproj를 Release Win32로 먼저 빌드한다. 이 프로젝트에 SimpleIni, TProtocol/include, TNetLib/TNetLib 헤더 경로를 제공한 후 Servers\TServer.sln의 TLoginSvr, TWorldSvr, TMapSvr, TControlSvr 대상을 빌드한다. 실행 파일은 Servers\Services에 나온다.

run_4story_native.py는 Login → World → Map 순으로 실행하고 각 리스너를 확인한다. 선택 인수 --control은 Control을 추가한다. 실행 로그는 output\4story_server에 저장된다. 네이티브 리스너의 로컬 주소는 0.0.0.0이다.

## WebSocket ↔ TCP 초안

4story_bridge.js는 Node.js와 프로젝트의 ws 의존성을 사용한다. 기본 리스너는 127.0.0.1:8186이고 STORY_BRIDGE_PORT로 바꿀 수 있다. STORY_BRIDGE_ORIGIN은 허용할 브라우저 페이지의 Origin이며 기본값은 http://localhost:8080이다.

| 브리지 경로 | TCP 대상 |
|---|---|
| /4story/login | 127.0.0.1:4816 |
| /4story/map | 127.0.0.1:5816 |
| /health | 브리지 프로세스 상태 |

패킷 헤더는 리틀엔디언 16바이트다. 오프셋 0은 헤더를 포함한 전체 패킷 길이인 uint16, 오프셋 2는 메시지 ID인 uint16, 오프셋 4는 순번인 uint32, 오프셋 8은 64비트 체크섬이다. 암호화 상태에서도 길이 필드는 평문이다. 브리지는 이 길이로 TCP 스트림을 분할하고 WebSocket 바이너리 메시지 하나당 게임 패킷 하나를 전달한다. 서버와 클라이언트의 XOR·체크섬 및 클라이언트 송신 RC4 처리에는 기존 프로토콜 구현을 참조할 수 있다.

게임 세션 순서는 CS_LOGIN → CS_GROUPLIST → CS_CHANNELLIST → CS_CHARLIST → CS_START다. CS_START_ACK가 알려주는 맵 접속 경로에 연결한 뒤 CS_CONNECT_REQ로 캐릭터와 로그인 세션을 연결한다. 이후 CS_CHARINFO_ACK, CS_MOVE 및 CS_SKILLUSE 계열을 웹 게임의 렌더링과 입력에 대응시킬 수 있다.

현재 Frontier의 /ws에서 쓰는 JSON join, move, attack, cast는 프로젝트의 프로토타입 메시지다. 브리지 초안의 계약은 4Story 바이너리 프레임이다. Frontier 로그인과 캐릭터 선택, 좌표·엔티티 변환, 서버 응답을 화면 상태에 반영하는 어댑터는 후속 연동 범위다.

소스 위치는 Lib\Own\TProtocol\include\CSProtocol.h, Lib\Own\TNetLib\TNetLib\Packet.cpp 및 각 서버의 CSHandler.cpp와 CSSender.cpp다.

