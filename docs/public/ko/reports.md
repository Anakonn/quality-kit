---
title: "자동 검사 실패 원인 찾기"
description: "종료 코드를 읽고 실제로 쓰는 도구가 미사용으로 표시될 때 해결합니다."
sidebar:
  group: quality-kit
  label: "보고서와 실패 원인"
  order: 30
tags: ["CI","JSON","dead-code"]
draft: false
---

## 보고서 저장하기

아래 예시의 로컬 진단 파일은 언제든 삭제할 수 있습니다. CI에서 보관할 결과는 별도 산출물 경로에 직접 저장하세요.

~~~sh
mkdir -p .wtmp
npx quality-kit check --json --max-warnings 0 > .wtmp/quality-report.json
~~~

`ruleId`, `severity`, `location`을 읽으세요. 연관 위치에는 중복 코드 양쪽이나 순환 참조에 포함된 파일이 표시될 수 있습니다. 보고서를 공유하기 전 경로와 규칙 메시지를 확인하세요.

- **0**이면 정한 기준을 통과했습니다.
- **1**이면 규칙을 위반했거나 전체 경고 수가 한도를 넘었습니다.
- **2**이면 설정, 도구, 입력에 오류가 있습니다. `doctor`부터 실행하세요.
- **130**이면 도중에 중단된 상태입니다. 다시 실행하세요.

## 사용 중인 도구가 미사용으로 표시될 때

터미널에서만 실행하는 도구는 프로젝트 안에 사용 흔적이 없을 수 있습니다. 예를 들어 `@anakonn/docs-cli`를 설치하고 문서 설정을 마친 프로젝트라면 실제 검사 명령을 패키지 스크립트에 등록해 실행해 보세요.

~~~sh
npm pkg set "scripts.docs:check=docs-kit check --all --max-warnings 0"
npm run docs:check
npx quality-kit dead-code
~~~

기존에 같은 이름의 스크립트가 있다면 내용을 먼저 확인하세요. 더 이상 사용하지 않는 의존성은 제거합니다.

## 서식 변경 전에 확인하기

`npx quality-kit format`으로 서식 문제를 확인합니다. 파일을 바꿀 때만 `npx quality-kit format --write`를 실행하세요. 도중에 실패해도 일부 파일이 바뀔 수 있으니 차이를 확인하세요. 병합 전 [전체 검사](index.md)를 다시 실행합니다.
