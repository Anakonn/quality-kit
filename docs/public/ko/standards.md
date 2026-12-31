---
title: "Elysia API와 Drizzle 마이그레이션 검사하기"
description: "프로젝트의 적용 규칙을 확인하고 진단을 해결한 뒤 운영 이력과 비교합니다."
sidebar:
  group: quality-kit
  label: "API와 DB 검사"
  order: 25
tags: ["Elysia","Drizzle","PostgreSQL"]
draft: false
---

## 적용되는 검사 확인하기

프로젝트에 설치한 CLI를 실행하세요. 파일을 읽어 검사하므로 서버 실행이나 DB 연결이 필요 없습니다. 마이그레이션도 실행하지 않습니다.

~~~sh
npx quality-kit guide
npx quality-kit guide elysia structure
npx quality-kit guide drizzle transaction
npx quality-kit check --json
~~~

첫 명령은 감지한 기술과 루트를 보여 줍니다. 주제를 지정하면 프로젝트 밖에서도 설정 없이 안내를 볼 수 있습니다. 결과에 `ELY005`가 있으면 `npx quality-kit guide ELY005`로 적용 조건과 예시를 확인하세요. `--json`을 붙이면 자동화 도구에서도 읽을 수 있습니다.

| 모듈 | 감지 기준 | 확인할 내용 |
| --- | --- | --- |
| `elysia` | 앱 코드에서 Elysia 인스턴스 생성 | `src/index.ts`에서 실행하고 `src/app.ts`에서 조립합니다. `src/routes/<기능>/index.ts`에서 HTTP 요청을 받고 서비스에는 필요한 값만 전달합니다. |
| `drizzle` | PostgreSQL 어댑터 또는 스키마 사용 | 컬럼 이름을 명시합니다. TypeScript는 camelCase, SQL은 snake_case를 사용합니다. 절대 시각에 시간대를 포함하고 외래 키 삭제 정책을 선언합니다. |
| `migration` | PostgreSQL용 Drizzle 출력 설정이나 이력 | 생성한 SQL과 스냅샷, 저널을 함께 관리합니다. 직접 작성한 변경은 `custom_` 이름과 SQL 상단 설명을 확인합니다. |

Eden 클라이언트, 타입 참조, 의존성 목록만으로 서버 검사를 켜지 않습니다. 단순 상태 확인 기능은 컨트롤러 하나면 충분합니다. 필요한 파일은 자유롭게 추가하세요. 서비스에서 직접 DB를 사용할 수 있습니다. 다른 기능은 공개 서비스나 모델을 통해 사용합니다.

## 스키마 누락 해결하기

JSON 본문을 받고 성공 시 사용자, 충돌 시 오류를 반환하는 경로라면 입력과 두 응답을 선언합니다. Elysia 1은 핸들러 뒤에, Elysia 2는 핸들러 앞에 옵션을 전달합니다.

~~~ts
const options = {
  body: Create.Body,
  response: { 200: Create.User, 409: Create.Conflict }
};
~~~

`t.Pick(UserSchema, ['id', 'name'])`처럼 공개할 필드를 선택하거나 API 모델을 직접 정의하세요. 성공과 거절은 앱 테스트로 확인합니다. 동적 플러그인의 실제 동작과 트랜잭션의 업무 범위는 정적 검사만으로 판단할 수 없습니다.

## 필요한 경우에만 루트 지정하기

자동 감지로 설명하기 어려운 구조는 [설정 파일](configuration.md)의 `modules`에 지정하세요. 루트는 CLI 실행 프로젝트 기준입니다. 스키마와 마이그레이션 폴더는 각 DB 루트 아래에 있습니다.

~~~json
{
  "schemaVersion": 1,
  "modules": {
    "elysia": { "roots": ["apps/api"] },
    "drizzle": { "roots": ["packages/db"], "schema": "src/tables", "migrations": "drizzle" }
  }
}
~~~

실제 사용하는 루트는 모두 적어야 합니다. 사용 중인 루트를 누락하거나 필수 규칙을 끄면 설정 오류가 발생합니다. 타입스크립트 설정이 여러 개라면 `--root`로 프로젝트별로 실행합니다.

## 운영 반영 준비하기

평소에는 `npx quality-kit check`를 실행합니다. 스키마 변경은 Drizzle Kit으로 생성하세요. 두 변경 사이에 기존 데이터를 채워야 한다면 Custom Migration을 만들고 설명 아래에 SQL을 작성합니다.

~~~sh
npx drizzle-kit generate --custom --name=custom_backfill
~~~

~~~sql
-- 목적: 기존 프로필의 표시 이름 채우기
-- 실행 순서: display_name 추가 후 필수 제약 적용 전
UPDATE profiles SET display_name = name WHERE display_name IS NULL;
~~~

`npx drizzle-kit check`도 실행합니다. 운영에 반영한 이력은 그대로 유지하세요. 운영 PR 전에 개발 중에만 생긴 중간 이력을 정리하면서 데이터 변경에 필요한 순서는 보존합니다. 빈 DB에서 새로 설치하고 기존 데이터가 있는 DB에서도 업그레이드를 검증합니다.

~~~sh
npx quality-kit check --release --base origin/prod --json
~~~

GitHub Actions에서는 대상 브랜치가 `prod`인 PR에서 `check`를 실행하면 릴리스 검사가 자동으로 켜집니다. 비교할 운영 커밋을 CI에서 미리 준비하세요. CLI는 브랜치 전환과 원격 다운로드 없이 Git 객체를 읽습니다. 필요한 기준이 없으면 [종료 코드 2](reports.md), 운영 이력을 변경했거나 새 순서가 충돌하면 종료 코드 1을 반환합니다.
