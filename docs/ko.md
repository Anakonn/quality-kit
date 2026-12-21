# Quality Kit 빠른 시작

Quality Kit은 TypeScript 프로젝트의 포맷, 린트, 타입, 미사용 코드, 중복, 복잡도, 순환 참조와 팀별 규칙을 한 번에 검사합니다. 첫 버전은 단일 패키지와 하나의 tsconfig를 대상으로 합니다. Linux x64 또는 macOS arm64에서 Node.js 24·26을 사용하세요. Bun 프로젝트에서도 CLI를 실행할 때 Node가 필요합니다.

## 1. 패키지 준비

저장소에서 설치 파일을 직접 만들 수 있습니다. 의존성 설치 후에는 검사에 네트워크가 필요하지 않습니다.

```sh
git clone https://github.com/Anakonn/quality-kit.git
cd quality-kit
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
npm pack --ignore-scripts
```

외부 프로젝트를 변경하기 전에 `node scripts/smoke.mjs npm`을 실행해 보세요. 임시 라이브러리를 만들고 설치 파일로 8개 검사를 실행합니다. 마지막 인자를 `pnpm`이나 `bun`으로 바꿔도 됩니다.

## 2. 검사할 프로젝트에서 실행

생성한 파일의 실제 경로를 사용합니다. 프로젝트에 TypeScript 7이 이미 설치돼 있으면 해당 버전을 유지하세요.

```sh
pnpm add -D -E /path/to/quality-kit-0.1.0.tgz typescript@7.1.2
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

`format --write`를 명시하면 선택한 파일을 수정한 뒤 다시 검사합니다. 중간에 실패했을 때는 `changedFiles`와 Git 변경 내역을 확인하세요. 기존 프로젝트에 도입할 때는 각 검사를 병행하고, 실제 번들 구성과 생성 파일을 확인한 뒤 필요한 예외만 지정하세요. 기존 테스트와 프레임워크별 검증은 유지합니다.
