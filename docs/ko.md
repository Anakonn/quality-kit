# Quality Kit 빠른 시작

[사용자 안내](public/ko/index.md) · [English](public/en/index.md)

Quality Kit은 TypeScript 프로젝트의 포맷, 린트, 타입, 미사용 코드, 중복, 복잡도, 순환 참조와 팀별 규칙을 한 번에 검사합니다. Elysia와 PostgreSQL용 Drizzle은 패키지별로 감지합니다. 기본 타입 검사는 한 번에 하나의 tsconfig를 사용합니다. Linux x64 또는 macOS arm64에서 Node.js 24·26을 사용하세요. Bun 프로젝트에서도 CLI를 실행할 때 Node가 필요합니다.

## 1. npm에서 설치

검사할 프로젝트에서 사용하는 패키지 관리자에 맞춰 한 줄만 실행하세요. 이미 TypeScript 7을 사용한다면 `typescript@7`은 빼고 기존 버전을 유지하세요. 설치 후에는 네트워크 없이 검사할 수 있습니다.

```sh
npm install --save-dev --save-exact quality-kit@0.2.0 typescript@7
pnpm add -D -E --ignore-scripts quality-kit@0.2.0 typescript@7
bun add --dev --exact quality-kit@0.2.0 typescript@7
```

위 pnpm 명령은 이번 설치에서만 설치 스크립트를 건너뜁니다. 지원 환경에서는 `@ast-grep/cli`의 설치 후 스크립트를 실행하지 않아도 검사할 수 있습니다.

소스에서 빌드하거나 임시 프로젝트에서 기본 검사와 모듈 검사를 실행하려면 [개발 환경 안내](../README.md#development)를 참고하세요.

Quality Kit은 소스 탐색 시 `.wtmp/`, `.generated/`, `.runtime/`과 루트 `artifacts/packages/`를 건너뜁니다. 일회성 진단 사본만 `.wtmp/`에 두고 루트 `.gitignore`에 `/.wtmp/`를 추가하세요. 다음 단계에서 쓸 보고서는 별도 산출물로 보관하세요.

## 2. 검사할 프로젝트에서 실행

`package.json`의 `scripts`에서 아직 Quality Kit을 호출하지 않는다면 `"quality": "quality-kit check"`를 추가하세요. 터미널에서만 실행하면 미사용 의존성으로 표시될 수 있습니다.

아래 예시는 pnpm을 사용합니다. npm이나 Bun에서는 `./node_modules/.bin/quality-kit`으로 직접 실행할 수 있습니다.

```sh
pnpm exec quality-kit doctor
pnpm exec quality-kit check
```

`doctor`에서 검사별 파일 수와 진입점, 컴파일러 버전을 확인합니다. 설정이 없으면 `base`로 시작합니다. 빌드된 파일만 내보내는 라이브러리는 `entry`에 원본 경로를 지정합니다. Worker는 먼저 환경 타입을 생성하세요.

```sh
pnpm exec quality-kit init --preset cloudflare-worker
pnpm exec quality-kit init --preset cloudflare-worker --write
```

첫 명령으로 내용을 확인하고 두 번째 명령으로 `quality.config.ts`를 생성합니다. 기존 설정은 덮어쓰지 않습니다. 설정은 정적 리터럴만 지원합니다. 두 형식의 예제는 [Worker 설정](../examples/worker.json)과 [전체 설정 안내](./configuration.md)를 참고하세요.

## 3. 결과 읽기

| 종료 코드 | 의미 |
| --- | --- |
| 0 | 검사 완료. 허용한 경고 수 이내입니다. |
| 1 | 오류가 있거나 전체 경고 한도를 넘었습니다. |
| 2 | 입력·설정·도구 실행 오류가 있어 결과를 신뢰할 수 없습니다. |
| 130 | 사용자가 검사를 중단했습니다. |

`quality-kit check --json --max-warnings 0`으로 경고까지 차단하고 [JSON 결과](../schemas/report-v1.schema.json)를 받을 수 있습니다. `diagnostics`는 코드 위반, `failures`는 실행 장애입니다. `quality-kit dupes`처럼 실패한 검사만 다시 실행해도 같은 기준을 적용합니다.

`format --write`를 명시하면 선택한 파일을 수정한 뒤 다시 검사합니다. 중간에 실패했을 때는 `changedFiles`와 Git 변경 내역을 확인하세요. 기존 테스트와 프레임워크별 검증은 유지합니다.

## 4. Elysia와 Drizzle 검사

`pnpm exec quality-kit guide`로 적용 범위를 확인하고, `pnpm exec quality-kit guide ELY005`로 규칙별 수정 예시를 조회하세요. `--json`으로 받은 `mode`, `checks`, `diagnostics[].suggestion`과 `diagnostics[].guide`를 자동화에 사용할 수 있습니다.

기술을 선택하면 해당 필수 검사가 적용됩니다. 설정으로 실제 패키지 경로와 DB 스키마 위치를 지정할 수 있습니다. 규칙별 비활성화와 파일별 면제는 지원하지 않습니다. 업데이트는 [새 버전의 전체 검사](public/ko/standards.md)를 충족한 뒤 정확한 버전으로 고정하세요.

GitHub Actions에서 `prod` 대상 PR은 `check`만 실행해도 릴리스 모드로 전환됩니다. 다른 환경에서는 `pnpm exec quality-kit check --release --base origin/prod`처럼 실행하세요. 비교 기준은 호출하는 환경에서 준비합니다. 운영 이력은 보존하고 미배포 변경만 정리하세요.
