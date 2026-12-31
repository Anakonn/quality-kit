# 아나콘 quality-kit Elysia·Drizzle 모범 패턴 통합 설계서

| 항목 | 내용 |
|---|---|
| 문서 상태 | 확정 |
| 문서 버전 | v1.0 |
| 대상 | `quality-kit` |
| 개발 범위 | quality-kit 저장소 내부 |
| 목적 | 개발 구조 표준화 및 반복적인 구현 실수 예방 |
| 적용 방식 | 기술 자동 감지 및 독립 모듈 검사 |
| 배포 방식 | 기존 npm 패키지 통합 배포 |
| 완료 기준 | 패키지 구현, 자체 검증, 문서화 및 배포 완료 |

---

## 1. 개요

### 1.1 배경

아나콘은 여러 제품과 서비스를 독립적인 저장소에서 개발하고 운영한다. AI 에이전트와 개발자가 함께 작업하면서 동일한 기술을 사용하는 프로젝트에서도 서로 다른 구현 방식이 발생하고 있다.

대표적인 문제는 다음과 같다.

- Elysia의 Controller, Service, Model 책임 혼재
- 프로젝트마다 달라지는 기본 폴더 구조
- 기능 간 불필요한 내부 구현 의존
- API 요청 및 응답 스키마 누락
- DB 스키마와 API 계약의 불분명한 경계
- Drizzle의 컬럼 선언 및 네이밍 불일치
- 날짜와 시간 타입 선택 오류
- 외래 키 삭제 정책 누락
- 마이그레이션 파일과 Snapshot의 불일치
- 개발 단계에서 반복 생성된 마이그레이션의 운영 이력 누적

이러한 문제를 저장소별 문서와 코드 리뷰로 반복해서 관리하면 개발자와 AI 에이전트 모두에게 불필요한 작업이 발생한다.

기존 quality-kit에 기술별 개발 표준, 모범 패턴 안내 및 자동 검사 기능을 통합하여 공통으로 활용한다.

### 1.2 목적

1. 동일한 기술을 사용하는 프로젝트의 기본 구조를 통일한다.
2. 반복적이고 명확하게 판별할 수 있는 구현 실수를 예방한다.
3. AI 에이전트와 개발자가 같은 개발 기준을 활용하도록 한다.
4. 공통 개발 가이드의 중복 작성과 유지보수 비용을 줄인다.
5. 개발 단계와 운영 전환 단계에 적합한 검증 기준을 제공한다.
6. 공식 프레임워크와 ORM의 기능을 최대한 활용한다.
7. 개발 생산성과 프로젝트의 독립성을 유지한다.

### 1.3 작업 범위

이번 개발은 quality-kit 패키지의 기능 완성을 목표로 한다.

#### 포함

- 기존 quality-kit 구조 분석 및 확장
- Elysia 모범 패턴 검사
- Drizzle 모범 패턴 검사
- PostgreSQL 기반 Migration 검사
- 기술 자동 감지
- 설정 파일 확장
- 개발 가이드 및 CLI 제공
- AI 에이전트용 구조화된 출력
- 릴리스 검사 기능
- 자체 테스트 및 테스트용 프로젝트 구성
- 성능 및 호환성 검증
- 패키지 문서 작성
- npm 패키지 생성 및 배포 검증

#### 제외

- ANKK를 포함한 다른 프로젝트의 코드 수정
- 다른 저장소에 quality-kit 설치 및 업데이트
- 다른 저장소의 디렉터리 구조 변경
- 다른 저장소의 마이그레이션 정리
- 다른 저장소의 CI/CD 변경
- 다른 서비스의 데이터베이스 접속 및 변경
- 프로젝트별 AGENTS.md 수정
- 실제 서비스 배포 및 운영 전환

패키지의 완성 여부는 quality-kit 저장소 내부의 테스트와 독립적인 소비자 환경 검증으로 판단한다.

### 1.4 비목표

다음 기능은 개발하지 않는다.

- 새로운 API 프레임워크
- Elysia 전용 Wrapper
- Drizzle 전용 ORM 추상화 계층
- 공통 Service 및 Repository 런타임
- 프로젝트 생성기
- 기능별 코드 자동 생성기
- 자체 마이그레이션 실행 엔진
- 데이터베이스 관리 시스템
- 비즈니스 로직 자동 판정 시스템
- 모든 개발 방식을 통제하는 포괄적인 규칙 시스템

---

## 2. 핵심 설계 원칙

### 2.1 기술 선택의 자유

각 프로젝트는 요구사항에 적합한 기술을 자유롭게 선택한다.

선택한 기술에는 해당 기술의 표준을 적용한다.

Elysia와 Drizzle은 독립적으로 도입할 수 있으며 어느 한 기술이 다른 기술의 사용을 요구하지 않는다.

### 2.2 최소한의 강제

필수 검사 규칙은 다음 조건을 모두 충족해야 한다.

- 실제로 발생했거나 충분히 예상 가능한 중요한 문제를 예방한다.
- 적용 대상과 조건을 명확하게 정의할 수 있다.
- 정상 구현과 위반 구현을 안정적으로 구분할 수 있다.
- 검사 도입과 유지보수에 필요한 비용보다 효과가 크다.
- 정상적인 기술 활용과 프로젝트 확장을 방해하지 않는다.

위 조건을 충족하지 못하는 모범 패턴은 가이드로 관리한다.

### 2.3 단순성 유지

- 작은 기능에는 작은 구조를 허용한다.
- 재사용이 필요한 시점에 공통화한다.
- 불필요한 계층과 추상화를 도입하지 않는다.
- 기존 분석 엔진과 공식 기술 기능을 우선 활용한다.
- 향후 발생할 수 있는 문제를 이유로 복잡한 관리 시스템을 미리 도입하지 않는다.

### 2.4 개별 예외 금지

필수 검사에는 개별 예외를 허용하지 않는다.

다음 기능은 신규 모듈에서 제공하지 않는다.

- 파일별 필수 규칙 무시
- 특정 라인 검사 제외
- 필수 규칙 비활성화
- 오류를 경고로 변경하는 설정
- 기존 위반 코드의 영구 면제 목록
- 기술별 임의 예외 관리 파일

정상적인 구현이 필수 규칙을 위반하는 경우 해당 규칙의 적용 조건이나 분석 방법을 개선한다.

### 2.5 공식 기술 기능 우선

Elysia와 Drizzle이 제공하는 기능을 우선 사용한다.

기존 도구가 제공하는 검증을 quality-kit 내부에서 중복 구현하지 않는다.

아나콘의 별도 표준은 프로젝트 간 일관성 확보와 반복적인 실수 예방에 필요한 영역으로 한정한다.

### 2.6 런타임 독립성

quality-kit은 개발 의존성으로 동작한다.

서비스의 실행 구조, 배포 산출물, DB 연결 및 런타임 성능에 영향을 주지 않아야 한다.

---

## 3. 규칙 체계

### 3.1 규칙 분류

| 분류 | 정의 | 처리 방식 |
|---|---|---|
| **필수** | 적용 조건을 충족하면 반드시 지켜야 하는 규칙 | 검사 실패 |
| **선택** | 도입 여부를 자유롭게 결정하는 기능 | 도입 시 관련 필수 규칙 적용 |
| **가이드** | 권장하는 구현 방식과 설계 기준 | 개발 가이드 제공 |
| **제거** | 검사 및 별도 관리의 실익이 낮은 항목 | 규칙으로 등록하지 않음 |

실제 패키지에는 필수 규칙, 선택 기능 및 가이드를 관리한다. 제거 항목은 설계 결정 이력으로만 남긴다.

### 3.2 선택 기능의 적용

| 기술 또는 기능 | 도입 | 도입 후 처리 |
|---|---|---|
| Elysia | 선택 | Elysia 적용 규칙 검사 |
| Drizzle ORM | 선택 | ORM 관련 적용 규칙 검사 |
| Drizzle Schema | 선택 | 스키마 규칙 검사 |
| Drizzle Migration | 선택 | Migration 규칙 검사 |
| Repository | 선택 | 기능 의존성 기준 적용 |
| Custom Migration | 선택 | 이름과 설명 규칙 적용 |
| OpenAPI | 선택 | 관련 개발 가이드 제공 |
| DB Trigger | 선택 | Migration 관리 기준 적용 |

선택 기능을 사용한다는 이유로 불필요한 추가 설정을 요구하지 않는다.

### 3.3 검증 책임

검증 방법을 다음과 같이 구분한다.

| 구분 | 담당 | 검증 대상 |
|---|---|---|
| 정적 검사 | quality-kit | 구조, 선언, 의존성, 파일 정합성 |
| 릴리스 정적 검사 | quality-kit | 운영 기준 이력 및 변경 구성 |
| 패키지 자체 실행 테스트 | quality-kit 테스트 | 분석 결과와 CLI 동작 |
| 기술 호환성 테스트 | quality-kit 테스트 | 공식 도구와의 호환성 |
| 서비스 계약 테스트 | 향후 사용 프로젝트 | API 실제 요청 및 응답 |
| 서비스 DB 테스트 | 향후 사용 프로젝트 | 데이터 정합성, 업무 트랜잭션 |
| 설계 검토 | 개발자 및 AI | 업무 의미, 성능, 적합성 |

서비스의 업무 동작에 대한 검증은 이번 패키지 구현의 완료 조건에 포함하지 않는다.

### 3.4 정적 분석의 한계

quality-kit은 코드와 설정에서 확인할 수 있는 사실을 기준으로 판단한다.

다음과 같은 내용은 자동 검사로 단정하지 않는다.

- 실제 업무 규칙의 적합성
- 모든 런타임 데이터의 유효성
- 특정 DB 인덱스의 성능 효과
- 트랜잭션이 필요한 업무의 전체 범위
- SQL 변경이 가져오는 모든 데이터 영향
- 동적으로 구성되는 코드의 실제 실행 결과

정확한 판별이 어려운 경우 정상 구현을 위반으로 간주하지 않는다.

다만 파일 분석 실패, 잘못된 설정, 지원하지 않는 마이그레이션 형식 등으로 필수 검사를 실행하지 못한 경우에는 검사 불가 사실을 명확하게 보고한다.

검사에 실패한 상태와 검사하지 못한 상태를 구분한다.

---

## 4. 패키지 아키텍처

### 4.1 패키지 통합 방식

기존 `quality-kit`에 모듈형으로 통합한다.

별도의 npm 패키지와 독립 저장소를 생성하지 않는다.

통합에 따른 기대 효과는 다음과 같다.

- 하나의 개발 의존성 관리
- 공통 분석 엔진 재사용
- 기술별 검사 기능의 독립적인 실행
- 설정 및 CLI 일관성 확보
- 배포 및 버전 관리 단순화
- 개발 가이드의 일관성 확보

### 4.2 논리 구조

```text
quality-kit
│
├── Core
│   ├── Configuration
│   ├── Technology Detection
│   ├── File Discovery
│   ├── Static Analysis
│   ├── Rule Registry
│   └── Diagnostics
│
├── Modules
│   ├── Existing Modules
│   ├── Elysia
│   ├── Drizzle
│   └── Migration
│
├── Guides
│   ├── Elysia
│   ├── Drizzle
│   ├── API
│   └── Migration
│
└── CLI
    ├── Existing Commands
    ├── check
    └── guide
```

논리적인 책임을 기준으로 한 구조이며 실제 디렉터리는 기존 quality-kit 구현을 존중하여 확장한다.

### 4.3 검사 흐름

```mermaid
flowchart TD
    A[quality-kit check] --> B[설정 및 프로젝트 범위 확인]
    B --> C[기술 자동 감지]

    C --> D[기존 공통 검사]
    C --> E[Elysia]
    C --> F[Drizzle]
    C --> G[Migration]

    E --> H[구조 및 의존성 검사]
    F --> I[스키마 정합성 검사]
    G --> J[Migration 기본 검사]

    D --> K[검사 결과 수집]
    H --> K
    I --> K
    J --> K

    K --> L{release 모드}
    L -->|기본| M[결과 출력]
    L -->|release| N[운영 기준 이력 비교]
    N --> M

    style C fill:#dbeafe,stroke:#2563eb,color:#111
    style E fill:#ede9fe,stroke:#7c3aed,color:#111
    style F fill:#dcfce7,stroke:#16a34a,color:#111
    style G fill:#fef3c7,stroke:#d97706,color:#111
    style N fill:#fee2e2,stroke:#dc2626,color:#111
```

각 모듈은 독립적으로 실행되며 필요한 경우 공통 분석 결과를 공유한다.

### 4.4 의존성 정책

- 기존 quality-kit 분석 엔진을 우선 재사용한다.
- 기존 AST 및 import 분석 기능을 활용한다.
- Elysia와 Drizzle을 패키지의 필수 런타임 의존성으로 추가하지 않는다.
- 기술을 사용하지 않는 프로젝트에는 해당 기술의 추가 설치를 요구하지 않는다.
- 기술별 실제 패키지는 quality-kit 자체 테스트의 개발 의존성으로 사용할 수 있다.
- 새로운 의존성은 기능 중복, 설치 크기, 실행 시간 및 유지보수 비용을 검토하고 추가한다.

### 4.5 검사 실행 원칙

일반적인 quality-kit 검사 과정에서는 다음 동작을 수행하지 않는다.

- 애플리케이션 실행
- 개발 서버 시작
- DB 연결
- Migration 적용
- 프로젝트 소스 수정
- 프레임워크 설치
- 외부 API 호출
- 프로젝트의 임의 설정 코드 실행

검사는 가능한 한 정적이고 재현 가능한 방식으로 구성한다.

---

## 5. 기술 자동 감지 및 설정

### 5.1 기본 동작

자동 감지를 기본으로 한다.

도입 시 별도의 설정 파일이 없어도 일반적인 프로젝트 구조에서 필요한 검사가 동작해야 한다.

다음 정보를 조합하여 사용 기술과 적용 범위를 판단한다.

- 패키지 의존성
- 소스 코드의 import와 실제 사용
- 프레임워크 설정
- 프로젝트 디렉터리 구조
- DB 스키마 선언
- Migration 관리 파일
- 워크스페이스 구성

### 5.2 기술별 감지 기준

| 대상 | 주요 판단 근거 | 활성화 범위 |
|---|---|---|
| Elysia Server | 서버 인스턴스, 라우트 구성 | Elysia 서버 검사 |
| Elysia Client | Eden 및 타입 전용 사용 | 서버 검사 미적용 |
| Drizzle ORM | DB 클라이언트, ORM 쿼리 | ORM 관련 검사 |
| Drizzle Schema | 테이블 및 컬럼 선언 | Schema 검사 |
| Drizzle Migration | Kit 설정, Migration 파일 | Migration 검사 |
| PostgreSQL | PostgreSQL dialect 및 스키마 | PostgreSQL 전용 검사 |

기술의 의존성 설치 여부만으로 서버 검사나 DB 검사를 활성화하지 않는다.

### 5.3 지원 조합

| 프로젝트 구성 | Elysia | Drizzle Schema | Migration |
|---|:---:|:---:|:---:|
| Elysia API | ✓ | — | — |
| Elysia + Drizzle | ✓ | ✓ | 사용 시 |
| Hono + Drizzle | — | ✓ | 사용 시 |
| Drizzle 스키마 전용 | — | ✓ | 사용 시 |
| Drizzle + 직접 SQL | — | ✓ | 사용 시 |
| Eden 전용 클라이언트 | — | — | — |
| 일반 프런트엔드 | — | — | — |

초기 DB 전용 규칙은 PostgreSQL을 대상으로 한다.

다른 dialect에 PostgreSQL 전용 규칙을 적용하지 않는다. 향후 실제 사용이 발생하면 필요한 검사를 확장한다.

### 5.4 설정 재정의

프로젝트 구조상 자동 감지만으로 정확한 범위 지정이 어려운 경우 설정을 사용할 수 있다.

다음은 논리적인 설정 예시다.

```ts
export default {
  modules: {
    elysia: {
      roots: ['apps/api']
    },
    drizzle: {
      roots: ['packages/db'],
      schema: 'src/libs/db/schema',
      migrations: 'drizzle'
    }
  }
}
```

실제 설정 파일 이름 및 문법은 기존 quality-kit 설정 체계를 유지한다.

#### 허용

- 모노레포의 프로젝트 루트 지정
- 기술 사용 위치 지정
- 독립 DB 패키지의 역할 지정
- 스키마 및 Migration 관리 위치 지정
- 선택 기능 구성
- 릴리스 비교 기준 구성

#### 금지

- 실제 사용하는 기술의 검사 비활성화
- 필수 규칙의 임의 변경
- 특정 파일의 필수 검사 제외
- 표준 구조를 우회하기 위한 경로 재지정

설정은 프로젝트의 기술 구조를 설명하는 용도로 사용한다.

### 5.5 모노레포

모노레포는 실제 애플리케이션과 패키지 단위로 구분한다.

```text
workspace/
├── apps/
│   ├── api/          Elysia
│   └── web/          Eden Client
└── packages/
    ├── db/           Drizzle
    └── shared/       공통 타입
```

위 구성에서 API에는 Elysia 서버 규칙을 적용하고 DB 패키지에는 Drizzle 규칙을 적용한다.

프런트엔드와 공통 타입 패키지에는 해당 기술을 실제 사용하는 범위만 반영한다.

### 5.6 기술 버전

초기 구현에서는 Elysia와 Drizzle의 버전별 규칙 세트를 분리하지 않는다.

공통적인 구조와 사용 패턴을 기준으로 검사한다.

버전에 따른 실제 문법이나 산출물 차이가 확인되는 경우 필요한 분석 로직만 분리한다.

공통 규칙을 유지하는 것과 모든 버전의 호환성을 보장하는 것은 구분한다. 검증된 버전 범위는 패키지 문서에 명시한다.

---

## 6. Elysia 표준

### 6.1 기능 중심 구조

```text
src/
├── index.ts
├── app.ts
├── env.ts
│
├── libs/
│   ├── db/
│   │   ├── index.ts
│   │   └── schema/
│   └── errors.ts
│
├── plugins/
│   ├── auth.ts
│   └── request-id.ts
│
└── routes/
    ├── health/
    │   └── index.ts
    │
    ├── user/
    │   ├── index.ts
    │   ├── model.ts
    │   └── service.ts
    │
    └── organization/
        ├── index.ts
        ├── model.ts
        ├── service.ts
        ├── repository.ts
        └── permissions.ts

test/
├── user.test.ts
└── organization.test.ts
```

#### 구조 원칙

- 표준 역할에 해당하는 파일과 폴더의 위치를 통일한다.
- 사용하지 않는 파일이나 빈 폴더는 만들지 않는다.
- 추가적인 폴더와 파일은 자유롭게 구성한다.
- 단순한 기능은 `index.ts`만으로 구성할 수 있다.
- 기능이 성장하면 해당 기능 폴더 내부에서 책임별로 분리한다.
- 표준 구조를 대체하는 중복된 계층 구조는 사용하지 않는다.

### 6.2 파일별 책임

| 위치 | 책임 | 생성 조건 |
|---|---|---|
| `src/index.ts` | 실행 환경 진입점 | 서버 애플리케이션 |
| `src/app.ts` | 애플리케이션 조립 | 서버 애플리케이션 |
| `src/env.ts` | 환경 설정 및 검증 | 필요시 |
| `src/libs/` | 공통 라이브러리 | 필요시 |
| `src/libs/db/` | DB 클라이언트 및 스키마 | DB 사용 시 |
| `src/plugins/` | 공통 HTTP 처리 | 공통 플러그인 사용 시 |
| `routes/{feature}/index.ts` | HTTP Controller | 기능 라우트 정의 시 |
| `model.ts` | 스키마 및 타입 | 별도 분리 시 |
| `service.ts` | 비즈니스 로직 | 별도 분리 시 |
| `repository.ts` | 데이터 접근 | 선택 |
| `test/` | 테스트 | 독립 테스트 작성 시 |

### 6.3 애플리케이션 구성

애플리케이션 구성과 실행 환경 진입점을 분리한다.

```ts
// src/app.ts

import { Elysia } from 'elysia'
import { user } from './routes/user'
import { organization } from './routes/organization'

export const app = new Elysia()
  .use(user)
  .use(organization)

export type App = typeof app
```

실행 환경의 연결은 `src/index.ts`에서 처리한다.

| 대상 | 역할 |
|---|---|
| Bun | 서버 실행 |
| Cloudflare Workers | Worker 요청 처리 연결 |
| 테스트 | 애플리케이션 직접 참조 |

특정 실행 환경의 `.listen()` 호출을 모든 프로젝트에 강제하지 않는다.

### 6.4 Controller

Controller는 HTTP와 관련된 처리를 담당한다.

#### 주요 책임

- 라우트 정의
- 입력 스키마 연결
- 요청 파라미터 처리
- 헤더와 쿠키 처리
- 인증 결과 전달
- Service 호출
- HTTP 응답 구성

#### 필수

- 기능 Controller는 해당 기능의 `index.ts`에 구성한다.
- Controller에서 DB 클라이언트 및 Repository를 직접 사용하지 않는다.
- 직접 정의한 JSON API에 필요한 스키마를 적용한다.

#### 가이드

Service에는 필요한 데이터만 전달한다.

```ts
return getUser(params.id)
```

전체 요청 Context를 전달하는 구조는 피한다.

```ts
return getUser(context)
```

### 6.5 Model

Model은 API가 입력받고 반환하는 데이터의 계약을 정의한다.

#### 주요 책임

- Body
- Params
- Query
- Response
- Error Response
- 스키마에서 파생되는 TypeScript 타입

#### 필수

- Model에서 DB 연결을 생성하거나 쿼리를 실행하지 않는다.
- DB 스키마를 직접 공개할 때는 공개 필드를 명시적으로 제한한다.

#### 가이드

- 스키마에서 TypeScript 타입을 파생한다.
- 동일한 구조의 인터페이스 중복 작성을 피한다.
- 단일 라우트의 간단한 스키마는 Controller에 함께 둘 수 있다.
- 재사용하거나 복잡한 스키마는 `model.ts`로 분리한다.

### 6.6 Service

Service는 업무 규칙과 데이터 처리를 담당한다.

#### 허용

- 직접 DB 접근
- 다른 기능의 공개 Service 호출
- 일반 함수 또는 클래스 사용
- Repository 분리
- 트랜잭션 처리
- 추가적인 기능 내부 파일 구성

#### 필수

- HTTP 전체 Context에 직접 의존하는 구조를 사용하지 않는다.
- 다른 기능의 내부 구현을 직접 참조하지 않는다.

#### 가이드

Service는 업무에 필요한 값을 명시적으로 입력받는다.

단순한 DB 접근은 Service에서 직접 수행하고 복잡한 쿼리 관리나 데이터 접근 재사용이 필요한 시점에 Repository를 도입한다.

### 6.7 기능 간 의존성

```mermaid
flowchart TB
    subgraph A[Organization]
        AC[Controller]
        AM[Model]
        AS[Service]
        AR[Repository]
        AC --> AM
        AC --> AS
        AS --> AR
    end

    subgraph B[User]
        BC[Controller]
        BM[Model]
        BS[Service]
        BR[Repository]
        BC --> BM
        BC --> BS
        BS --> BR
    end

    AS --> BS
    AM --> BM

    AR --> DB[(Database)]
    BR --> DB
    BS --> DB

    style BM fill:#dcfce7,stroke:#16a34a,color:#111
    style BS fill:#dcfce7,stroke:#16a34a,color:#111
    style BR fill:#fef3c7,stroke:#d97706,color:#111
```

| 의존 관계 | 허용 |
|---|:---:|
| Controller → 같은 기능 Service | ✓ |
| Controller → 같은 기능 Model | ✓ |
| Service → DB | ✓ |
| Service → 같은 기능 Repository | ✓ |
| 다른 기능 → 공개 Service | ✓ |
| 다른 기능 → 공개 Model | ✓ |
| Controller → DB | ✕ |
| Controller → Repository | ✕ |
| 다른 기능 → 내부 Repository | ✕ |
| 다른 기능 → 내부 구현 파일 | ✕ |
| 기능 간 런타임 순환 의존 | ✕ |

애플리케이션 조립을 위한 `app.ts`의 Controller 참조는 기능 간 내부 의존 관계에 포함하지 않는다.

타입 전용 참조와 런타임 의존 관계를 구분한다.

---

## 7. API 계약 표준

### 7.1 적용 범위

서비스가 직접 정의하고 소유하는 JSON API를 대상으로 한다.

다음 인터페이스는 각각의 프로토콜과 소유 관계에 따라 범위를 구분한다.

- 파일 다운로드
- 리다이렉트
- 본문 없는 응답
- SSE 및 스트리밍
- WebSocket
- 외부 라이브러리가 소유하는 라우트
- 외부 제공자가 요청 규격을 정의하는 Webhook

### 7.2 요청 및 응답 스키마

#### 필수

- 직접 정의한 API의 입력 데이터에는 필요한 검증 스키마를 적용한다.
- JSON 성공 응답 스키마를 정의한다.
- API가 명시적으로 정의한 업무 오류의 응답 스키마를 제공한다.
- 공통 플러그인과 그룹에서 제공하는 스키마도 인정한다.

#### 검사 범위

quality-kit은 스키마 선언과 확인 가능한 적용 관계를 검사한다.

실제 반환 데이터와 응답 계약의 일치 여부는 서비스 테스트가 담당한다.

입력값의 존재 여부와 검증 방식이 정적으로 확인되지 않는 경우 무조건적인 스키마 누락으로 판정하지 않는다.

### 7.3 DB 스키마 재사용

DB 스키마와 API Model은 서로 다른 책임을 가진다.

공통 데이터 제약조건을 재사용하되 외부 공개 범위를 명시적으로 결정한다.

```mermaid
flowchart TD
    A[Drizzle Schema] --> B[공통 검증 스키마]
    B --> C[공개 필드 명시적 선택]
    C --> D[API 전용 필드 및 검증]
    D --> E[API Model]
    F[독립 API 스키마] --> E
    E --> G[Request]
    E --> H[Response]
    E --> I[TypeScript Types]

    style C fill:#dcfce7,stroke:#16a34a,color:#111
    style E fill:#dbeafe,stroke:#2563eb,color:#111
```

#### 권장 방식

```ts
const UserResponse = t.Pick(UserSchema, [
  'id',
  'name',
  'createdAt'
])
```

직접 정의하는 방식도 허용한다.

```ts
const UserResponse = t.Object({
  id: t.String(),
  name: t.String(),
  createdAt: t.String()
})
```

#### 금지 대상

- 외부 공개 필드가 제한되지 않은 DB 전체 스키마의 직접 사용
- DB에 컬럼이 추가되면 외부 공개 범위가 자동 확장되는 구조

구체적인 API 모델 생성 라이브러리나 특정 `Pick` 문법은 강제하지 않는다.

### 7.4 성공 응답 가이드

단일 데이터는 직접 반환한다.

```json
{
  "id": "123",
  "name": "Anakonn"
}
```

목록에는 `items`를 사용한다.

```json
{
  "items": []
}
```

페이지네이션이 필요한 경우 `pagination`을 추가한다.

```json
{
  "items": [],
  "pagination": {
    "nextCursor": null,
    "hasMore": false
  }
}
```

이 형식은 API 설계 가이드로 제공한다.

### 7.5 오류 응답 가이드

직접 정의한 업무 오류에는 안정적인 오류 식별자와 메시지를 제공한다.

```json
{
  "code": "ORGANIZATION_NOT_FOUND",
  "message": "조직을 찾을 수 없습니다.",
  "status": 404
}
```

| 필드 | 기준 |
|---|---|
| `code` | 업무 오류 식별자 |
| `message` | 전달 가능한 오류 설명 |
| `status` | 선택, 사용 시 실제 HTTP 상태와 일치 |
| `details` | 필요한 추가 정보 |

- 오류 식별자는 `UPPER_SNAKE_CASE`를 권장한다.
- 반복되는 오류는 필요에 따라 클래스로 재사용한다.
- 클라이언트는 오류 식별자를 기준으로 분기한다.
- 내부 DB 오류, 스택 및 민감한 정보의 외부 노출을 방지한다.

실제 오류 의미와 정보 노출 여부는 서비스 계약 테스트 및 코드 리뷰에서 검증하도록 안내한다.

### 7.6 페이지네이션 가이드

| 구분 | Cursor | Offset |
|---|---|---|
| 사용처 | 피드, 로그, 메시지 | 목록, 검색, 관리자 화면 |
| 요청 | `cursor`, `limit` | `page`, `limit` |
| 응답 | `nextCursor`, `hasMore` | `page`, `limit` |
| 전체 건수 | 선택 | 선택 |
| 전체 페이지 수 | 선택 | 선택 |

- 서비스에 적합한 조회 수 기본값과 상한을 정한다.
- 동일한 정렬 값을 가진 데이터에서도 결과 순서를 결정할 수 있도록 한다.
- 전체 건수와 페이지 수는 필요한 경우 제공한다.

페이지네이션 구현의 세부사항은 필수 정적 검사에 포함하지 않는다.

### 7.7 null과 undefined

| 값 | 의미 |
|---|---|
| 필드 생략 | 미전달 |
| `undefined` | 내부 처리에서 값 미제공 |
| `null` | 명시적인 값의 부재 |
| `""` | 빈 문자열 |
| `0` | 숫자 0 |
| `false` | 거짓 |
| `[]` | 빈 목록 |

부분 수정 API에서는 생략한 필드의 기존 값을 유지한다.

nullable 필드에 전달한 `null`은 명시적인 값 제거로 처리한다.

이러한 의미가 실제 API와 DB 변경 과정에서 일치하도록 구현하고 테스트하는 방법을 가이드에 포함한다.

---

## 8. Drizzle 표준

### 8.1 스키마 구조

일반적인 API 프로젝트에서는 다음 구조를 권장한다.

```text
src/
└── libs/
    └── db/
        ├── index.ts
        ├── schema/
        │   ├── users.ts
        │   ├── organizations.ts
        │   └── organization-members.ts
        └── relations.ts

drizzle/
drizzle.config.ts
```

독립 DB 패키지에서는 해당 패키지의 루트를 기준으로 스키마 관리 위치를 구성할 수 있다.

- DB 클라이언트와 스키마의 책임을 분리한다.
- 테이블이 증가하면 기능이나 업무 영역별로 파일을 분리한다.
- 스키마 관리 위치를 명확하게 유지한다.
- Migration 산출물은 해당 Drizzle Kit이 제공하는 공식 형식을 따른다.

### 8.2 네이밍

| 대상 | 기준 | 분류 |
|---|---|---|
| DB 테이블 | `snake_case` | 필수 |
| DB 컬럼 | `snake_case` | 필수 |
| TypeScript 컬럼 속성 | `camelCase` | 필수 |
| 테이블 이름 직접 지정 | 명시적 선언 | 필수 |
| 컬럼 이름 직접 지정 | 명시적 선언 | 필수 |
| DB 객체 이름 | `snake_case` | 필수 |
| 테이블 복수형 | `users` | 가이드 |
| TypeScript 타입 | `PascalCase` | 가이드 |
| API JSON 필드 | `camelCase` | 가이드 |
| API URL | `kebab-case` | 가이드 |

```ts
export const organizationMembers = pgTable(
  'organization_members',
  {
    organizationId: uuid('organization_id').notNull(),
    userId: uuid('user_id').notNull(),

    createdAt: timestamp('created_at', {
      withTimezone: true
    }).defaultNow().notNull()
  }
)
```

컬럼명을 명시하여 TypeScript 속성과 데이터베이스 이름을 독립적으로 관리한다.

### 8.3 DB 객체 이름

| 대상 | 권장 명명 규칙 |
|---|---|
| Primary Key | `{table}_pk` |
| Foreign Key | `{table}_{columns}_fk` |
| Unique Constraint | `{table}_{columns}_uq` |
| Unique Index | `{table}_{columns}_uidx` |
| Index | `{table}_{columns}_idx` |
| Check Constraint | `{table}_{purpose}_ck` |
| Trigger | `{table}_{purpose}_trg` |

자동 생성된 이름이 필수 네이밍 기준을 충족하면 인정한다.

PostgreSQL 기본 환경에 정의하는 식별자는 63바이트 이내로 관리한다.

표준 접미사의 사용과 구체적인 축약 방식은 가이드로 제공한다.

### 8.4 날짜와 시간

| 의미 | PostgreSQL | API 권장 표현 |
|---|---|---|
| 절대 시각 | `timestamptz` | UTC ISO 8601 |
| 생성·수정 시각 | `timestamptz` | UTC ISO 8601 |
| 만료 및 예약 시각 | `timestamptz` | UTC ISO 8601 |
| 달력 날짜 | `date` | `YYYY-MM-DD` |
| 시간 | `time` | `HH:mm:ss` |
| 지역 시간대 | 별도 식별자 | IANA 시간대 |

#### 필수 검사

절대 시각으로 명확하게 식별되는 PostgreSQL 컬럼은 시간대가 포함된 타입을 사용한다.

```ts
createdAt: timestamp('created_at', {
  withTimezone: true
}).defaultNow().notNull()
```

검사에서는 `*_at` 등 표준 명명에 따라 판별할 수 있는 범위를 적용한다.

시간대 없는 데이터가 필요한 정상적인 사용을 일괄 금지하지 않는다.

### 8.5 생성 및 수정 시각

`created_at`, `updated_at`을 사용하는 경우 초기 DB 기본값을 설정한다.

```ts
createdAt: timestamp('created_at', {
  withTimezone: true
}).defaultNow().notNull(),

updatedAt: timestamp('updated_at', {
  withTimezone: true
}).defaultNow().notNull()
```

수정 시각 갱신은 프로젝트 요구사항에 따라 선택한다.

| 방법 | 권장 조건 |
|---|---|
| Drizzle `$onUpdate()` | Drizzle을 통해 변경하는 경우 |
| PostgreSQL Trigger | 여러 경로에서 동일한 갱신이 필요한 경우 |
| 애플리케이션 직접 처리 | 업무별 갱신 조건이 다른 경우 |

모든 테이블에 생성 시각과 수정 시각을 일괄 요구하지 않는다.

Trigger 사용도 선택 기능으로 제공한다.

### 8.6 외래 키

외래 키의 삭제 정책은 명시적으로 지정한다.

```ts
organizationId: uuid('organization_id')
  .notNull()
  .references(() => organizations.id, {
    onDelete: 'cascade'
  })
```

| 정책 | 일반적인 사용 조건 |
|---|---|
| `CASCADE` | 부모에 종속된 데이터 |
| `RESTRICT` | 참조 중인 데이터 삭제 방지 |
| `NO ACTION` | 참조 무결성과 제약조건 검사 시점 관리 |
| `SET NULL` | 연결을 제거하고 데이터를 유지 |
| `SET DEFAULT` | 유효한 기본 참조값이 존재 |

#### 필수 검사

- FK 삭제 정책 선언 여부
- `SET NULL`의 실제 대상 컬럼과 nullable 제약의 충돌 여부

업무 관계에 적합한 삭제 정책을 선택하는 방법은 가이드로 제공한다.

### 8.7 인덱스

#### 필수 검사

정의와 역할이 완전히 동일한 불필요한 중복 인덱스를 검사한다.

판단할 때 다음 요소를 고려한다.

- 대상 테이블
- 대상 컬럼과 순서
- 인덱스 방식
- 고유성
- 정렬 방향
- 조건식
- 표현식
- 포함 컬럼
- 제약조건과의 관계

동일성을 확정할 수 있는 범위에서만 중복으로 판단한다.

#### 가이드

- 외래 키 조회에 적합한 인덱스가 있는지 확인한다.
- 기존 PK, UNIQUE, 복합 인덱스를 활용한다.
- 실제 조회 빈도와 데이터 규모를 고려한다.
- 실행 계획을 확인하고 필요한 인덱스를 추가한다.
- 쓰기 성능과 저장 공간 비용을 고려한다.

모든 외래 키에 대한 인덱스 생성을 의무화하지 않는다.

### 8.8 쿼리 작성

- 일반적인 CRUD에는 Drizzle ORM 활용을 권장한다.
- 복잡한 집계와 PostgreSQL 고유 기능에는 직접 SQL을 허용한다.
- Drizzle을 스키마 및 Migration 관리에만 사용하는 구조도 지원한다.
- 별도의 Repository 계층은 선택적으로 사용한다.

---

## 9. 트랜잭션 가이드

### 9.1 기본 원칙

여러 데이터 변경이 하나의 업무 단위로 성공하거나 실패해야 한다면 트랜잭션으로 관리한다.

### 9.2 권장 구조

최상위 Service가 트랜잭션을 시작한다.

하위 Service와 Repository에는 동일한 `tx`를 명시적으로 전달한다.

```mermaid
sequenceDiagram
    participant C as Controller
    participant S as Main Service
    participant M as Sub Service
    participant R as Repository
    participant D as Database

    C->>S: 업무 요청
    S->>D: BEGIN
    S->>D: 첫 번째 변경
    S->>M: 작업 요청 및 tx 전달
    M->>R: tx 전달
    R->>D: 두 번째 변경

    alt 전체 성공
        S->>D: COMMIT
        S-->>C: 성공
    else 중간 실패
        S->>D: ROLLBACK
        S-->>C: 오류
    end
```

```ts
await db.transaction(async (tx) => {
  const organization = await createOrganization(
    tx,
    input
  )

  await createOwnerMember(tx, {
    organizationId: organization.id,
    userId: input.userId
  })
})
```

### 9.3 권장 사항

- 동일한 업무 트랜잭션에 참여하는 DB 작업은 전달받은 `tx`를 사용한다.
- 외부 네트워크 호출은 가능한 한 트랜잭션 밖에서 수행한다.
- Savepoint가 필요한 경우 중첩 트랜잭션을 사용한다.
- 단일 쿼리마다 별도의 트랜잭션을 강제하지 않는다.
- 트랜잭션 전파를 위해 별도 공통 프레임워크를 요구하지 않는다.

트랜잭션의 실제 정합성은 롤백과 동시성 테스트를 통해 검증하도록 안내한다.

초기 quality-kit에서는 업무 단위 및 트랜잭션 전파를 추론하는 별도 분석기를 구현하지 않는다.

---

## 10. Drizzle Migration 표준

### 10.1 기본 원칙

DB 구조 변경은 추적 가능한 Migration을 통해 관리한다.

일반 Migration과 Custom Migration을 모두 정식으로 지원한다.

| 구분 | 일반 Migration | Custom Migration |
|---|---|---|
| 생성 | `generate` | `generate --custom` |
| SQL | 자동 생성 | 직접 작성 |
| 주요 목적 | 스키마 변경 | 데이터 이전 및 추가 DB 기능 |
| Snapshot 직접 수정 | 금지 | 금지 |
| SQL 직접 작성 | 금지 | 허용 |
| 목적과 순서 설명 | 권장 | 필수 |

### 10.2 일반 Migration

```bash
bunx drizzle-kit generate
```

- Drizzle 스키마를 변경한다.
- 공식 생성 명령을 사용한다.
- 생성 결과를 검토한다.
- 일반 Migration SQL과 Snapshot을 임의로 수정하지 않는다.
- 자동 생성으로 처리하기 어려운 변경은 Custom Migration으로 분리한다.

### 10.3 Custom Migration

```bash
bunx drizzle-kit generate \
  --custom \
  --name=custom_backfill_organization_owner
```

#### 사용 대상

- 기존 데이터 변환
- 초기 데이터 등록
- 데이터 Backfill
- PostgreSQL Function
- Trigger
- 고급 데이터베이스 기능
- ORM이 직접 지원하지 않는 SQL 변경

#### 명명 규칙

사용자 지정 이름은 `custom_`으로 시작한다.

```text
20261231090000_custom_backfill_organization_owner/
└── migration.sql
```

Drizzle Kit이 자동으로 생성하는 순서 번호 또는 시간 정보 이후의 사용자 지정 이름을 대상으로 검사한다.

#### SQL 상단 설명

```sql
-- 목적
-- 기존 조직의 생성자를 최초 소유자로 등록한다.
--
-- 선행 조건
-- organization_members 테이블 생성 완료
--
-- 실행 순서
-- 조직 소유자 필수 제약조건 적용 전에 실행한다.
```

목적과 실행 순서를 확인할 수 있는 정보를 필수로 포함한다.

선행 조건이 없는 경우 그 사실을 명시할 수 있다.

### 10.4 관리 원칙

- 운영에 반영된 Migration은 수정하거나 삭제하지 않는다.
- Migration 이력과 Snapshot을 임의로 조작하지 않는다.
- 운영 스키마 변경은 추적 가능한 절차를 따른다.
- Custom Migration의 목적과 실행 순서를 보존한다.
- 운영 DB에 `drizzle-kit push`를 통한 직접 스키마 동기화를 사용하지 않는다.

### 10.5 정적 검사 범위

quality-kit은 다음 내용을 검사한다.

- Migration 디렉터리와 파일 구성
- 지원하는 공식 산출물 형식
- 확인 가능한 Snapshot 및 이력 정합성
- Custom Migration 이름 및 설명
- 기존 운영 Migration의 변경 여부
- 신규 Migration의 순서 및 충돌
- 비교 기준의 유효성

다음 내용은 정적 검사만으로 완전히 증명할 수 없으므로 실행 검증 가이드로 제공한다.

- 일반 SQL이 실제 공식 명령으로 생성됐는지 여부
- 현재 DB와 Snapshot의 완전한 일치 여부
- SQL 실행 성공 여부
- 업무 데이터의 보존 여부
- Custom Migration의 의미와 수행 결과

---

## 11. 개발 및 운영 Migration 이력 관리

### 11.1 환경별 원칙

| 구분 | dev | prod |
|---|---|---|
| 목적 | 개발과 검증 | 실제 서비스 운영 |
| 반복적인 Migration 생성 | 허용 | 필요한 변경만 반영 |
| DB 초기화 | 재생성 가능한 개발 DB에서 허용 | 금지 |
| 미반영 이력 정리 | 허용 | 해당 없음 |
| 기존 운영 이력 변경 | 금지 | 금지 |
| 데이터 보존 | 개발 환경 정책에 따라 결정 | 필수 |

개발 환경에서는 기능의 구현과 검증을 위해 반복적인 변경을 허용한다.

운영에는 최종 상태에 안전하게 도달하기 위해 필요한 변경 이력만 유지한다.

### 11.2 일반 Migration 통합

```text
현재 prod

001_initial
002_add_users
```

```text
개발 중 dev

001_initial
002_add_users
003_add_organizations
004_rename_organization
005_add_status
006_change_status
007_add_index
```

```text
운영 전환 준비 완료

001_initial
002_add_users
003_add_organizations
```

운영에 반영되지 않은 개발 중간 이력은 최신 prod를 기준으로 정리한다.

최종 스키마를 유지하면서 prod 기준 Snapshot으로부터 필요한 Migration을 다시 생성한다.

### 11.3 Custom Migration 포함

```text
001_initial
002_add_users
003_add_organizations
004_custom_backfill_organization_owner
005_apply_owner_constraints
```

데이터 이전과 제약조건 적용 순서가 중요하면 여러 단계의 Migration을 유지한다.

모든 변경을 하나의 Migration으로 통합하도록 요구하지 않는다.

### 11.4 릴리스 준비 가이드

```mermaid
flowchart TD
    A[dev 개발 완료] --> B[최신 prod 기준 확인]
    B --> C[운영 반영 이력과 신규 이력 구분]
    C --> D[일반 및 Custom 변경 분석]
    D --> E[불필요한 개발 중간 이력 정리]
    E --> F[최종 Migration 구성]
    F --> G[quality-kit check --release]
    G --> H[빈 DB 설치 검증]
    H --> I[운영 기준 업그레이드 검증]
    I --> J[데이터 보존 및 최종 스키마 확인]
    J --> K[운영 전환 준비 완료]

    style G fill:#dbeafe,stroke:#2563eb,color:#111
    style H fill:#dcfce7,stroke:#16a34a,color:#111
    style I fill:#dcfce7,stroke:#16a34a,color:#111
```

위 과정은 quality-kit이 제공하는 릴리스 표준 가이드다.

패키지는 정적 검사까지 담당하며 실제 DB 재구축과 업그레이드 실행은 소비 프로젝트의 검증 절차에 맡긴다.

### 11.5 릴리스 검사 기준

다음 경우 검사 실패로 처리한다.

- prod 기준에 존재하는 Migration 삭제
- 기존 운영 Migration SQL 변경
- 기존 운영 Snapshot 변경
- 운영 기준의 순서 및 이력 관계 훼손
- 신규 Migration과 기존 이력의 충돌
- 필수 비교 기준 확인 실패

신규 Migration의 개수만으로 불필요한 이력 여부를 판단하지 않는다.

기존 운영 이력을 보존하면서 필요한 변경만 유지했는지는 릴리스 리뷰와 실행 검증을 함께 활용한다.

---

## 12. 필수 검사 명세

초기 구현은 총 16개 검사 묶음으로 구성한다.

### 12.1 Elysia

| ID | 검사명 | 실패 조건 |
|---|---|---|
| `ELY001` | 표준 구조 | 적용 대상의 필수 진입점 또는 표준 역할 구조 위반 |
| `ELY002` | Controller 데이터 접근 | Controller의 직접적인 DB 또는 Repository 사용 |
| `ELY003` | Service HTTP 의존 | Service에서 확인 가능한 전체 HTTP Context 의존 |
| `ELY004` | 기능 간 의존성 | 내부 구현 직접 참조 또는 런타임 순환 의존 |
| `ELY005` | API 스키마 | 판별 가능한 직접 정의 API의 필수 스키마 누락 |
| `ELY006` | 공개 필드 제한 | 확인 가능한 DB 전체 스키마의 직접 공개 |

### 12.2 Drizzle

| ID | 검사명 | 실패 조건 |
|---|---|---|
| `DRZ001` | 스키마 구조 | 선언된 표준 스키마 관리 구조 위반 |
| `DRZ002` | DB 선언과 네이밍 | 명시적인 이름 누락 또는 필수 네이밍 위반 |
| `DRZ003` | 절대 시각 | 절대 시각 컬럼의 시간대 설정 누락 |
| `DRZ004` | 초기 시각 기본값 | 표준 생성·수정 시각 컬럼의 초기 DB 기본값 누락 |
| `DRZ005` | 외래 키 | 삭제 정책 누락 또는 SET NULL 대상의 제약 충돌 |
| `DRZ006` | DB 객체 정합성 | 식별자 길이 초과 또는 확인 가능한 중복 인덱스 |

### 12.3 Migration

| ID | 검사명 | 검사 모드 |
|---|---|---|
| `MIG001` | Migration 산출물과 이력 정합성 | 기본 |
| `MIG002` | Custom Migration 이름 및 설명 | 기본 |
| `MIG003` | 운영 기준 Migration 불변성 | release |
| `MIG004` | 신규 Migration 순서 및 이력 충돌 | release |

### 12.4 검사 구현 방법

| 검사 | 권장 분석 방법 |
|---|---|
| 파일 구조 | 파일 경로 및 프로젝트 역할 분석 |
| 함수 호출 | AST 분석 |
| 스키마 | AST 및 참조 관계 분석 |
| 의존성 | Import 및 모듈 해석 |
| 순환 참조 | 런타임 의존 관계 그래프 |
| Migration | SQL 파일 및 메타데이터 분석 |
| 운영 이력 | Git 기준 트리 비교 |

복잡한 소스 코드의 의미를 문자열 검색에만 의존하여 판정하지 않는다.

### 12.5 고위험 오탐 방지

다음 항목은 구현 시 특히 주의한다.

| 검사 | 정상 구현으로 고려할 사례 |
|---|---|
| ELY002 | DB 스키마 타입만 참조하는 경우 |
| ELY003 | Elysia의 상태 또는 오류 타입만 사용하는 경우 |
| ELY004 | 타입 전용 참조, 경로 별칭, 재내보내기 |
| ELY005 | 상위 그룹 또는 공통 플러그인에서 스키마 적용 |
| ELY006 | 공개 필드를 선택한 파생 스키마 |
| DRZ002 | 공통 컬럼 헬퍼 및 스키마 조합 |
| DRZ003 | 달력 날짜 및 의도적인 지역 시각 |
| DRZ006 | 조건이나 제약 역할이 다른 유사 인덱스 |
| MIG001 | 지원하는 공식 산출물 형식의 차이 |
| MIG004 | 필요한 데이터 이전을 위한 다단계 Migration |

각 필수 규칙의 지원 범위는 테스트로 확인하고 문서화한다.

---

## 13. CLI 설계

### 13.1 명령 체계

```bash
quality-kit check
quality-kit check --release

quality-kit guide
quality-kit guide elysia
quality-kit guide drizzle
quality-kit guide api
quality-kit guide migration

quality-kit guide ELY002
quality-kit guide DRZ005
quality-kit guide MIG003
```

기존 명령은 유지하며 실제 명령어 충돌이 있다면 기존 사용자의 호환성을 우선한다.

### 13.2 기본 검사

```bash
quality-kit check
```

실행 범위는 다음과 같다.

- 기존 공통 검사
- 프로젝트 설정 확인
- 기술 자동 감지
- Elysia 필수 검사
- Drizzle 필수 검사
- Migration 기본 검사

사용하지 않는 모듈은 실행하지 않는다.

### 13.3 릴리스 검사

```bash
quality-kit check --release
```

기본 검사 전체를 포함한다.

Migration을 관리하는 프로젝트에서는 운영 기준과의 비교를 추가로 수행한다.

#### 비교 기준

- 기본 운영 브랜치는 `prod`로 한다.
- CI가 제공하는 대상 브랜치와 기준 커밋을 활용할 수 있도록 한다.
- 모노레포에서는 해당 프로젝트의 Migration 범위를 기준으로 비교한다.
- 비교에 필요한 Git 정보는 호출 환경이 준비한다.
- 비교 기준을 확인할 수 없으면 원인과 해결 방법을 출력한다.
- Migration을 관리하지 않는 프로젝트에 prod 이력을 요구하지 않는다.

quality-kit은 비교를 위해 작업 브랜치를 변경하거나 Git 이력을 수정하지 않는다.

### 13.4 개발 가이드

```bash
quality-kit guide
```

현재 프로젝트에서 감지한 기술과 관련 표준을 안내한다.

기술 및 세부 주제를 지정하면 프로젝트 외부에서도 해당 가이드를 조회할 수 있다.

```bash
quality-kit guide elysia structure
quality-kit guide elysia service
quality-kit guide drizzle schema
quality-kit guide drizzle transaction
quality-kit guide migration release
```

#### 가이드 제공 항목

1. 목적
2. 적용 대상
3. 표준 구조
4. 필수 규칙
5. 선택 기능
6. 권장 패턴
7. 정상 예제
8. 위반 예제
9. 수정 방법
10. 공식 참고 문서

파일 또는 기능 코드를 자동 생성하지 않는다.

### 13.5 AI 에이전트 지원

```bash
quality-kit check --json
quality-kit check --release --json
quality-kit guide elysia --json
quality-kit guide ELY002 --json
```

JSON 출력은 안정적인 기계 판독 형식으로 제공한다.

```json
{
  "success": false,
  "mode": "default",
  "modules": ["elysia", "drizzle"],
  "diagnostics": [
    {
      "ruleId": "ELY002",
      "file": "src/routes/user/index.ts",
      "line": 14,
      "column": 5,
      "message": "Controller에서 DB를 직접 사용하고 있습니다.",
      "suggestion": "DB 접근을 같은 기능의 Service로 이동하세요.",
      "guide": "quality-kit guide ELY002"
    }
  ]
}
```

구체적인 JSON 필드는 기존 구조화 출력과의 호환성을 검토하여 확정한다.

---

## 14. 진단 메시지 및 오류 처리

### 14.1 진단 원칙

각 진단에서 다음 사항을 확인할 수 있어야 한다.

- 규칙 ID
- 위반 위치
- 위반 원인
- 수정 방향
- 관련 가이드 조회 명령

### 14.2 진단 예시

```text
✖ ELY002  Controller에서 DB를 직접 사용하고 있습니다.

  src/routes/organization/index.ts:14:5

  데이터 조회를 같은 기능의 service.ts로 이동하세요.

  quality-kit guide ELY002
```

```text
✖ DRZ003  절대 시각 컬럼에 시간대 설정이 없습니다.

  src/libs/db/schema/users.ts:21:3

  created_at 컬럼에 withTimezone을 설정하세요.

  quality-kit guide DRZ003
```

```text
✖ MIG003  운영 기준 Migration이 변경되었습니다.

  drizzle/20261201000000_initial/migration.sql

  기존 운영 이력을 복원하고 신규 Migration을 작성하세요.

  quality-kit guide MIG003
```

### 14.3 검사 불가

```text
✖ 릴리스 검사를 완료할 수 없습니다.

  prod 비교 기준이 현재 Git 이력에 존재하지 않습니다.

  CI에서 비교에 필요한 기준 커밋을 준비하세요.
```

검사 불가를 규칙 위반으로 표시하지 않는다.

필수 검사를 완료하지 못했으면 전체 검사 성공으로 처리하지 않는다.

### 14.4 정상 출력

```text
quality-kit

Detected
  ✓ Elysia
  ✓ Drizzle PostgreSQL
  ✓ Drizzle Migration

Checks
  ✓ Common
  ✓ Elysia
  ✓ Drizzle
  ✓ Migration

All required checks passed.
```

기본 출력에는 적용되지 않는 가이드나 반복적인 권고 메시지를 추가하지 않는다.

CLI 종료 코드는 기존 quality-kit의 호환성을 유지하면서 성공, 규칙 위반, 실행 실패를 구분할 수 있도록 한다.

---

## 15. 개발 가이드 관리

### 15.1 공통 원본

규칙 설명과 실제 검사 결과가 서로 달라지지 않도록 공통 규칙 정보를 관리한다.

```ts
interface RuleDefinition {
  id: string
  module: string
  title: string
  description: string
  applicability: string
  mode: 'default' | 'release'
  guide: string
}
```

구체적인 구현은 기존 규칙 등록 체계와 통합한다.

### 15.2 가이드 구성

```text
guides/
├── elysia/
│   ├── overview.md
│   ├── structure.md
│   ├── controller.md
│   ├── model.md
│   └── service.md
│
├── drizzle/
│   ├── overview.md
│   ├── schema.md
│   ├── datetime.md
│   ├── indexes.md
│   └── transaction.md
│
├── api/
│   ├── response.md
│   ├── errors.md
│   ├── pagination.md
│   └── nullable.md
│
└── migration/
    ├── overview.md
    ├── custom.md
    └── release.md
```

가이드는 패키지에 함께 포함하여 네트워크 접속 없이 조회할 수 있도록 한다.

### 15.3 가이드와 패키지 버전

설치된 quality-kit 버전에 해당하는 가이드를 제공한다.

일반적인 공식 문서 링크는 추가 참고 자료로 제공한다.

원격 최신 가이드가 설치된 검사 규칙과 다르게 동작하는 문제를 방지한다.

### 15.4 신규 규칙 추가 기준

신규 필수 규칙을 제안할 때는 다음 내용을 검토한다.

| 검토 항목 | 판단 기준 |
|---|---|
| 문제 근거 | 실제 사례 또는 명확한 중대한 위험 |
| 반복 가능성 | 여러 프로젝트에서 발생할 수 있는가 |
| 기존 기능 | 기존 규칙이나 공식 도구로 해결 가능한가 |
| 적용 조건 | 대상과 범위가 명확한가 |
| 판별 정확성 | 정상 및 위반 코드를 구분할 수 있는가 |
| 유지보수 비용 | 도입 효과가 관리 비용보다 큰가 |
| 예외 필요성 | 개별 예외 없이 운영 가능한가 |

충분한 근거가 없는 내용은 우선 가이드로 제공한다.

---

## 16. 버전 및 호환성 정책

### 16.1 설치 버전

quality-kit은 소비 프로젝트의 `devDependencies`에 정확한 버전으로 설치하는 것을 표준으로 한다.

```json
{
  "devDependencies": {
    "quality-kit": "x.y.z"
  }
}
```

소비 프로젝트에는 범위 버전 대신 정확한 버전 사용을 안내한다.

### 16.2 업데이트

패키지 업데이트는 각 소비 프로젝트에서 독립적으로 결정한다.

신규 버전의 필수 규칙을 충족한 이후 해당 버전으로 전환한다.

기존 위반을 별도로 면제하는 기능은 제공하지 않는다.

### 16.3 패키지 호환성

- 기존 CLI 명령을 유지한다.
- 기존 설정 파일과 충돌하지 않도록 한다.
- 신규 기술을 사용하지 않는 프로젝트의 동작을 유지한다.
- 기존 검사 규칙의 의도하지 않은 변경을 방지한다.
- 신규 필수 규칙이 기존 프로젝트의 검사 결과를 변경하는 경우 릴리스 문서에 명시한다.
- 패키지 릴리스 버전은 실제 호환성 영향과 기존 버전 운영 정책을 고려하여 결정한다.

### 16.4 규칙 변경

| 변경 내용 | 관리 방향 |
|---|---|
| 가이드 오탈자 수정 | 일반 수정 |
| 검사 오탐 수정 | 오류 수정 |
| 공식 문법 지원 확대 | 호환성 개선 |
| 선택 기능 추가 | 기능 추가 |
| 필수 검사 추가 | 전환 영향 검토 |
| 기존 필수 검사 강화 | 호환성 영향 검토 |
| 규칙 ID 제거 및 변경 | 명시적 전환 안내 |

---

## 17. 성능 및 패키지 품질

### 17.1 성능 원칙

- 기술 감지는 가능한 한 초기에 완료한다.
- 비활성 모듈의 분석 작업을 실행하지 않는다.
- 같은 파일을 여러 검사에서 반복 파싱하지 않는다.
- 공통 AST 및 import 분석 결과를 재사용한다.
- 릴리스 비교에 필요한 분석은 `--release`에서만 실행한다.
- 가이드는 필요한 시점에 로드한다.
- 비용이 큰 전체 타입 분석은 필수적인 경우에만 사용한다.

### 17.2 패키지 용량

기존 패키지와 구현 완료 후 다음 항목을 비교한다.

- npm 압축 파일 크기
- 압축 해제 후 크기
- 직접 의존성 수
- 전체 설치 의존성 변화
- 기본 명령 실행 시간
- 모듈 활성화 시 검사 시간
- 메모리 사용량

측정 이전에 임의의 용량 제한이나 실행 시간 제한을 도입하지 않는다.

실측 결과를 바탕으로 신규 기능의 비용과 효과를 검토한다.

### 17.3 배포 구성

npm 패키지에 필요한 파일만 포함한다.

#### 포함

- CLI 실행 파일
- 검사 모듈
- 필수 분석 리소스
- 규칙 정의
- 개발 가이드
- README
- 라이선스 및 패키지 메타데이터

#### 제외

- 내부 개발 메모
- 실제 서비스 소스
- 내부 프로젝트 데이터
- 테스트용 DB
- 불필요한 Fixture
- 임시 파일
- 인증 정보 및 환경변수 파일

---

## 18. 자체 검증 전략

### 18.1 검증 환경

모든 기능은 quality-kit 내부에서 독립적으로 검증한다.

실제 서비스 저장소에 의존하지 않도록 대표적인 사용 형태를 테스트용 Fixture로 구성한다.

```text
tests/
├── unit/
├── integration/
├── cli/
├── package/
└── fixtures/
    ├── elysia-minimal/
    ├── elysia-api/
    ├── elysia-workers/
    ├── elysia-external-auth/
    ├── drizzle-schema/
    ├── drizzle-orm/
    ├── drizzle-sql-client/
    ├── elysia-drizzle/
    ├── migration/
    ├── monorepo/
    └── unrelated-project/
```

Fixture는 패키지 내부의 검증 전용 예제로 관리한다.

### 18.2 검증 단계

| 단계 | 검증 내용 |
|---|---|
| 단위 테스트 | 개별 규칙과 분석 함수 |
| 통합 테스트 | 기술 감지 및 모듈 간 조합 |
| CLI 테스트 | 명령, 출력, 종료 코드 |
| 공식 도구 호환성 | 실제 기술 산출물과 검사 결과 비교 |
| 릴리스 테스트 | 임시 Git 이력의 prod 비교 |
| 패키지 테스트 | npm 압축 파일 설치 및 실행 |
| 회귀 테스트 | 기존 quality-kit 기능 유지 |
| 성능 테스트 | 패키지 크기 및 실행 비용 |

### 18.3 기술 감지 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| DET01 | Elysia 단독 API | Elysia 활성화 |
| DET02 | Drizzle 단독 프로젝트 | Drizzle 활성화 |
| DET03 | Elysia와 Drizzle 동시 사용 | 두 모듈 활성화 |
| DET04 | Eden 타입 전용 사용 | 서버 검사 미적용 |
| DET05 | Drizzle Schema 전용 | Schema 검사 적용 |
| DET06 | Drizzle과 직접 SQL 사용 | 해당 범위 검사 |
| DET07 | 관련 기술 미사용 | 기존 검사만 실행 |
| DET08 | 모노레포 | 패키지별 독립 감지 |
| DET09 | 설정을 통한 정상 범위 지정 | 정상 적용 |
| DET10 | 필수 검사 제외 시도 | 구성 오류 |

### 18.4 Elysia 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| E01 | 단순 Health Controller | 통과 |
| E02 | 추가 기능 파일 | 통과 |
| E03 | Controller에서 직접 DB 사용 | 실패 |
| E04 | Service에서 직접 DB 사용 | 통과 |
| E05 | Service에 전체 HTTP Context 전달 | 확인 가능한 위반 실패 |
| E06 | 공개 Service 참조 | 통과 |
| E07 | 공개 Model 참조 | 통과 |
| E08 | 다른 기능의 내부 Repository 참조 | 실패 |
| E09 | 런타임 순환 의존 | 실패 |
| E10 | 타입 전용 참조 | 정상 구분 |
| E11 | 필수 JSON 응답 스키마 누락 | 실패 |
| E12 | 공통 응답 스키마 적용 | 통과 |
| E13 | 외부 인증 라이브러리 소유 라우트 | 범위 구분 |
| E14 | DB 전체 스키마 직접 공개 | 실패 |
| E15 | 명시적 공개 필드 선택 | 통과 |
| E16 | Cloudflare Workers 진입점 | 통과 |

### 18.5 Drizzle 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| D01 | 명시적 DB 컬럼명 | 통과 |
| D02 | DB 컬럼명 생략 | 실패 |
| D03 | 필수 네이밍 위반 | 실패 |
| D04 | 절대 시각의 시간대 설정 누락 | 실패 |
| D05 | 정상적인 날짜 전용 컬럼 | 통과 |
| D06 | 표준 생성 시각의 기본값 누락 | 실패 |
| D07 | Trigger 없는 수정 시각 | 통과 |
| D08 | FK 삭제 정책 누락 | 실패 |
| D09 | SET NULL과 NOT NULL 충돌 | 실패 |
| D10 | 완전히 동일한 중복 인덱스 | 실패 |
| D11 | 인덱스 조건이 다른 경우 | 통과 |
| D12 | 별도 인덱스가 없는 FK | 통과 |
| D13 | PostgreSQL 식별자 길이 초과 | 실패 |
| D14 | 공통 컬럼 헬퍼 사용 | 정상 구분 |

### 18.6 Migration 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| M01 | 공식 도구가 생성한 일반 Migration | 통과 |
| M02 | 정상 Custom Migration | 통과 |
| M03 | Custom 설명 누락 | 실패 |
| M04 | 확인 가능한 산출물 구조 불일치 | 실패 |
| M05 | 신규 Migration 정상 추가 | 통과 |
| M06 | prod 기준 기존 SQL 수정 | release 실패 |
| M07 | prod 기준 Snapshot 수정 | release 실패 |
| M08 | prod 기준 이력 삭제 | release 실패 |
| M09 | 미반영 개발 이력 통합 | 통과 |
| M10 | 필요한 다단계 Custom Migration | 통과 |
| M11 | 신규 이력 충돌 | 실패 |
| M12 | 필요한 Git 비교 기준 누락 | 검사 불가 |
| M13 | Migration 미사용 프로젝트의 release 검사 | 불필요한 이력 검사 미적용 |

### 18.7 공식 도구 호환성 검증

quality-kit의 자체 테스트 환경에서 실제 Elysia 및 Drizzle 패키지를 사용하여 다음 항목을 검증한다.

- 공식적으로 지원하는 Elysia 구조
- 실제 TypeScript import 및 스키마 선언
- Drizzle의 스키마 선언
- 공식 `generate` 산출물
- 공식 `generate --custom` 산출물
- 공식 Migration 검사 도구와의 결과 비교
- 패키지에 명시한 지원 버전의 호환성

필요한 경우 테스트 전용 임시 PostgreSQL을 이용하여 Fixture 자체의 정상 여부를 확인할 수 있다.

이러한 테스트용 실행 환경은 일반 `quality-kit check`의 요구사항에 포함하지 않는다.

### 18.8 npm 설치 검증

배포 전 실제 패키지 산출물을 생성하고 독립된 임시 소비자 프로젝트에서 검증한다.

```text
quality-kit 소스
       ↓
패키지 빌드
       ↓
npm pack
       ↓
압축 파일 구성 검사
       ↓
임시 소비자 프로젝트 설치
       ↓
CLI 및 가이드 실행
       ↓
정상·위반 프로젝트 검사
       ↓
배포 준비 완료
```

검증은 개발 저장소의 소스 경로나 설치된 개발 의존성을 참조하지 않는 환경에서 수행한다.

---

## 19. CI 및 배포

### 19.1 quality-kit 자체 CI

이번 작업에서는 quality-kit 저장소의 자체 CI만 구성하거나 개선한다.

```mermaid
flowchart TD
    A[quality-kit 변경] --> B[의존성 설치]
    B --> C[기존 품질 검사]
    C --> D[단위 테스트]
    D --> E[모듈 통합 테스트]
    E --> F[CLI 및 릴리스 검사 테스트]
    F --> G[기술 호환성 테스트]
    G --> H[패키지 빌드]
    H --> I[npm pack]
    I --> J[독립 설치 검증]
    J --> K[배포 가능 상태]

    K --> L[승인된 버전 발행]
    L --> M[레지스트리 설치 검증]

    style I fill:#fef3c7,stroke:#d97706,color:#111
    style J fill:#dcfce7,stroke:#16a34a,color:#111
    style M fill:#dbeafe,stroke:#2563eb,color:#111
```

의존성 설치와 빌드의 중복을 최소화한다.

### 19.2 소비 프로젝트 CI 가이드

다른 프로젝트에서 사용할 수 있도록 기본 검사와 릴리스 검사 연동 예시를 문서에 제공한다.

| 작업 | 권장 명령 |
|---|---|
| 일반 개발 검사 | `quality-kit check` |
| 일반 PR 검사 | `quality-kit check` |
| prod 대상 PR 검사 | `quality-kit check --release` |
| Migration 실행 검증 | 프로젝트별 DB 테스트 |

실제 소비 프로젝트의 CI는 수정하지 않는다.

### 19.3 npm 배포

배포 전 다음 사항을 확인한다.

- 기존 배포 정책 및 패키지 이름 유지
- 호환성에 적합한 버전 결정
- 변경사항 및 전환 가이드 작성
- npm 압축 파일 내용 확인
- 자체 테스트 전체 통과
- 독립 설치 검증 완료
- 기존 릴리스 및 인증 체계 활용

### 19.4 배포 후 검증

실제 npm 레지스트리에서 발행된 버전을 설치하여 다음을 확인한다.

- 설치된 버전 일치
- CLI 실행 성공
- 기술 자동 감지
- 기본 검사 실행
- 릴리스 검사 실행
- 가이드 및 JSON 출력
- 정상 및 위반 Fixture 결과
- 배포 파일과 사전 검증 산출물의 일치

다른 실제 서비스 저장소를 사용하지 않고 독립된 임시 프로젝트에서 진행한다.

---

## 20. 단계별 구현 계획

### 1단계. 기존 구조 분석 및 기반 정리

#### 작업

- 기존 quality-kit 소스와 구조 확인
- 현재 검사 엔진 및 규칙 등록 방식 확인
- 기존 CLI와 설정 호환성 분석
- 기존 테스트 실행 및 기준 결과 확보
- 현재 npm 패키지 크기 및 의존성 측정
- 모듈 확장에 필요한 최소한의 공통 구조 정리

#### 완료 조건

기존 기능의 검증 기준이 확보되고 신규 모듈의 구현 위치와 재사용 범위가 확정된다.

### 2단계. 기술 감지 및 공통 가이드

#### 작업

- 기술 자동 감지
- 적용 범위 설정
- 모노레포 처리
- 필수 규칙 및 선택 기능 등록 구조
- CLI 가이드 명령
- 기술별 및 규칙별 가이드
- JSON 출력
- 공통 진단 메시지

#### 완료 조건

별도 기술 설정이 없는 일반 프로젝트에서 자동 감지가 동작하고 설치된 패키지의 개발 가이드를 조회할 수 있다.

### 3단계. Elysia 모듈

#### 작업

- `ELY001`~`ELY006` 구현
- 표준 구조 검사
- Controller와 Service 책임 검사
- 모듈 의존성 분석
- API 스키마 선언 검사
- DB 공개 필드 검사
- Elysia 테스트 Fixture 작성

#### 완료 조건

Elysia 정상 구현과 대표적인 위반 구현을 구분하고 외부 라이브러리 라우트, 단순 기능 및 Workers 구조를 지원한다.

### 4단계. Drizzle 모듈

#### 작업

- `DRZ001`~`DRZ006` 구현
- DB 스키마 구조 및 선언 검사
- 네이밍 검사
- 날짜와 시간 타입 검사
- FK 정책 검사
- DB 객체 정합성 검사
- Drizzle 전용 Fixture 작성

#### 완료 조건

Drizzle ORM을 사용하는 구성과 스키마 관리에만 사용하는 구성을 모두 지원한다.

### 5단계. Migration 및 릴리스 검사

#### 작업

- `MIG001`~`MIG004` 구현
- 공식 Migration 산출물 분석
- 일반 및 Custom Migration 구분
- Custom 명명 및 설명 검사
- Git 기준 이력 비교
- `--release` 구현
- 임시 Git 저장소 기반 검증

#### 완료 조건

운영 기준 이력의 변경을 감지하고 정상적인 개발 이력 통합 및 다단계 Custom Migration을 지원한다.

### 6단계. 패키지 통합 및 품질 검증

#### 작업

- 전체 기술 조합 테스트
- CLI 통합 테스트
- 기존 기능 회귀 테스트
- 공식 도구 호환성 확인
- 오탐 및 누락 검토
- 정적 검사 성능 최적화
- 패키지 크기와 의존성 비교
- 독립 설치 검증
- 가이드와 실제 규칙 일치 확인

#### 완료 조건

실제 서비스 저장소에 의존하지 않고 quality-kit 자체 환경에서 모든 지원 기능을 재현하고 검증할 수 있다.

### 7단계. 문서화 및 패키지 배포

#### 작업

- README 갱신
- 기술별 가이드 완성
- 규칙 전체 목록 제공
- 설정 및 CLI 사용법 문서화
- 지원 버전과 검사 한계 명시
- 기존 사용자 전환 가이드 작성
- 릴리스 문서 및 버전 확정
- npm 패키지 발행
- 실제 레지스트리 설치 및 최종 검증

#### 완료 조건

발행된 quality-kit 버전을 독립된 환경에서 설치하고 전체 신규 기능과 기존 기능의 정상 동작을 확인한다.

**여기서 이번 개발 작업을 종료한다.**

---

## 21. 완료 기준

### 21.1 기능

- [ ] 기존 quality-kit의 기능을 유지한다.
- [ ] Elysia와 Drizzle을 독립적으로 감지한다.
- [ ] Drizzle 스키마 전용 구성을 지원한다.
- [ ] 모노레포의 기술 사용 범위를 구분한다.
- [ ] 설정 파일을 통한 적용 범위 재정의를 지원한다.
- [ ] 필수 규칙의 개별 예외를 허용하지 않는다.
- [ ] Elysia 검사 6개 묶음을 구현한다.
- [ ] Drizzle 검사 6개 묶음을 구현한다.
- [ ] Migration 검사 4개 묶음을 구현한다.
- [ ] 기본 검사와 릴리스 검사를 지원한다.
- [ ] 기술별 및 규칙별 가이드를 제공한다.
- [ ] AI 에이전트용 JSON 출력을 제공한다.

### 21.2 검사 품질

- [ ] 모든 필수 검사에 정상 및 위반 테스트가 존재한다.
- [ ] 주요 정상 구현의 오탐 방지 테스트를 통과한다.
- [ ] 적용되지 않는 기술의 검사를 실행하지 않는다.
- [ ] 검사 불가와 규칙 위반을 구분한다.
- [ ] 지원하는 공식 기술 버전과 호환성을 확인한다.
- [ ] 기존 기능 회귀 테스트를 통과한다.
- [ ] 검사 과정에서 프로젝트 코드를 변경하지 않는다.
- [ ] 일반 검사에서 DB 접속을 요구하지 않는다.

### 21.3 개발 경험

- [ ] CLI에서 표준 구조를 확인할 수 있다.
- [ ] 각 진단에 원인과 수정 방향이 표시된다.
- [ ] 설치 버전과 가이드 내용이 일치한다.
- [ ] 불필요한 가이드 경고가 누적되지 않는다.
- [ ] 네트워크 없이 설치된 가이드를 조회할 수 있다.
- [ ] 코드 생성 없이 개발 기준을 안내한다.

### 21.4 패키지 및 배포

- [ ] 패키지 산출물의 파일 구성을 확인한다.
- [ ] 패키지 크기와 의존성 변화를 검토한다.
- [ ] 기술 미사용 프로젝트의 실행 비용을 확인한다.
- [ ] 독립된 프로젝트에서 압축 파일 설치를 검증한다.
- [ ] CLI와 가이드가 배포 산출물에서 정상 동작한다.
- [ ] README 및 릴리스 문서를 작성한다.
- [ ] 승인된 버전의 npm 배포를 완료한다.
- [ ] 실제 레지스트리에서 재설치하여 최종 검증한다.

### 21.5 작업 범위

- [ ] quality-kit 외부 서비스 저장소를 변경하지 않는다.
- [ ] 실제 서비스의 DB 및 배포 환경을 변경하지 않는다.
- [ ] 다른 저장소의 패키지 버전을 변경하지 않는다.
- [ ] 다른 저장소 적용 여부를 완료 조건으로 사용하지 않는다.

---

## 22. 공식 참고 문서

#### Elysia

- [Elysia Best Practice](https://elysiajs.com/essential/best-practice)
- [Elysia 차세대 Best Practice](https://next.elysiajs.com/essential/best-practice/)
- [Elysia Validation](https://elysiajs.com/essential/validation)

#### Drizzle

- [Schema Declaration](https://orm.drizzle.team/docs/sql-schema-declaration)
- [PostgreSQL Column Types](https://orm.drizzle.team/docs/column-types/pg)
- [Indexes and Constraints](https://orm.drizzle.team/docs/indexes-constraints)
- [Transactions](https://orm.drizzle.team/docs/transactions)
- [Update](https://orm.drizzle.team/docs/update)
- [TypeBox Integration](https://orm.drizzle.team/docs/typebox)
- [Migrations](https://orm.drizzle.team/docs/migrations)
- [Drizzle Kit Generate](https://orm.drizzle.team/docs/drizzle-kit-generate)
- [Drizzle Kit Check](https://orm.drizzle.team/docs/drizzle-kit-check)

#### PostgreSQL

- [Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)
- [Multicolumn Indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html)
- [Date and Time Types](https://www.postgresql.org/docs/current/datatype-datetime.html)
- [Trigger Functions](https://www.postgresql.org/docs/current/plpgsql-trigger.html)
- [SQL Identifiers](https://www.postgresql.org/docs/current/sql-syntax-lexical.html)
- [LIMIT and OFFSET](https://www.postgresql.org/docs/current/queries-limit.html)

#### API 및 TypeScript

- [RFC 9457 — Problem Details for HTTP APIs](https://www.rfc-editor.org/rfc/rfc9457.html)
- [Google AIP-158 — Pagination](https://google.aip.dev/158)
- [TypeScript exactOptionalPropertyTypes](https://www.typescriptlang.org/tsconfig/exactOptionalPropertyTypes.html)

---

## 23. 최종 설계 원칙

> 기술 선택은 자유롭게 하고 선택한 기술의 기본 사용 방식은 표준화한다.
>
> 명확하게 판별할 수 있는 반복적인 실수는 자동 검사로 방지한다.
>
> 설계 판단이 필요한 영역은 가이드와 테스트를 통해 관리한다.
>
> 필수 규칙은 작고 명확하게 유지하며 개별 예외를 만들지 않는다.
>
> 개발 단계에서는 자유로운 실험을 허용하고 운영 전환 단계에서는 필요한 이력과 데이터 정합성을 보호한다.
>
> 새로운 관리 비용과 복잡성은 실제 필요성이 확인된 이후에 도입한다.
>
> quality-kit은 독립적으로 설치하고 사용할 수 있는 개발 품질 도구로 완성한다.
