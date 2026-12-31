---
title: "Quality Kit으로 프로젝트 검사하기"
description: "실행 환경을 확인하고 파일을 고치지 않고 검사합니다."
sidebar:
  group: quality-kit
  label: "설치와 첫 검사"
  order: 10
tags: ["TypeScript","Quality Kit"]
draft: false
---

## 타입스크립트 프로젝트 준비하기

`tsconfig.json`과 `src/index.ts` 같은 진입 파일이 있는 패키지 하나에서 시작하세요. Linux x64 또는 macOS arm64에서 Node.js 24나 26을 사용합니다. Bun 프로젝트에도 Node.js가 필요합니다. 이미 TypeScript 7을 쓰고 있다면 설치 명령에서 `typescript@7`을 빼세요.

~~~sh
npm install --save-dev --save-exact quality-kit@0.2.0 typescript@7
~~~

`package.json`의 `scripts`에서 아직 Quality Kit을 호출하지 않는다면 `"quality": "quality-kit check"`를 추가하세요. 터미널에서만 실행하면 미사용 의존성으로 표시될 수 있습니다.

~~~sh
npx quality-kit doctor
npx quality-kit check
~~~

Quality Kit은 소스 탐색 시 `.wtmp/`, `.generated/`, `.runtime/`과 루트 `artifacts/packages/`를 건너뜁니다. 일회성 진단 사본만 `.wtmp/`에 두고 루트 `.gitignore`에 `/.wtmp/`를 추가하세요. 다음 단계에서 쓸 보고서는 별도 산출물로 보관하세요.

## 첫 결과 읽기

`doctor`에서 도구 버전, 활성화한 검사, 진입 파일을 확인합니다. 앱이 실제로 실행하는 파일이 빠졌다면 [프리셋과 진입점](configuration.md)을 조정하세요.

`check`는 서식, 린트, 타입, 미사용 코드, 중복, 복잡도, 순환 참조를 검사합니다. 별도 규칙이 없으면 로컬 규칙 검사는 건너뜁니다. 실패한 항목에서 첫 번째 파일과 위치를 찾아 고치세요.

Elysia 서버나 PostgreSQL용 Drizzle을 사용한다면 [API와 DB 검사](standards.md)에서 추가 모듈과 운영 PR 준비 방법을 확인하세요.

## 한 항목만 다시 검사하기

~~~sh
npx quality-kit lint
npx quality-kit typecheck
npx quality-kit check
~~~

개별 검사를 통과하면 전체 검사를 반복하세요. 테스트와 프레임워크 전용 검사도 함께 유지하세요. 경고 한도는 [보고서와 실패 원인](reports.md)을 확인한 뒤 정하세요.
