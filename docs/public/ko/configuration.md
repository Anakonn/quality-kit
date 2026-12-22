---
title: "프리셋과 진입점 정하기"
description: "실행 코드와 테스트 보조 파일을 구분하고 검사 대상을 확인합니다."
sidebar:
  group: quality-kit
  label: "설정"
  order: 20
tags: ["configuration","Fallow"]
draft: false
---

## 시작 설정 고르기

- `base`는 `src/index.ts`, `index.js` 같은 파일을 찾습니다.
- `library`는 패키지 설정에 명시한 소스 진입점을 읽습니다. 컴파일 결과만 내보내는 패키지는 `entry`에 원본 파일을 지정하세요.
- `cloudflare-worker`는 `src/index.ts`를 사용합니다. Worker의 환경 타입은 검사 전에 생성하세요.

먼저 설정을 미리 보고, 적절하다면 파일을 만드세요.

~~~sh
npx quality-kit init --preset base
npx quality-kit init --preset base --write
~~~

## 프로젝트 구조에 맞추기

앱이 `src/server.ts`에서 시작한다면 `quality.config.ts`를 아래와 같이 편집하세요. 실제로 존재하는 소스 파일을 지정합니다.

~~~ts
import { defineConfig } from 'quality-kit';

export default defineConfig({
  schemaVersion: 1,
  preset: 'base',
  entry: ['src/server.ts'],
  supportEntry: ['tests/**/*.test.ts', 'scripts/**/*.ts'],
  lint: { typeAware: true }
});
~~~

설정에는 값을 직접 작성합니다. 설정 객체 안에서 환경 변수를 읽거나 함수를 호출할 수 없습니다. 배열을 지정하면 기존 목록 전체를 대체합니다. JSON과 TypeScript 설정이 모두 있다면 `--config`로 하나를 지정하세요.

## 선택한 파일 확인하기

`npx quality-kit doctor`로 실행 진입점과 보조 진입점을 확인하고 `npx quality-kit dead-code`를 실행하세요. 무시한 파일에서 타입 오류가 계속 보이면 타입스크립트 설정을 확인하세요. 컴파일러는 선택한 프로젝트 전체를 검사합니다.

[보고서 읽기](reports.md)
