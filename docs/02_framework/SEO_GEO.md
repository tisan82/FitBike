# SEO / GEO Standard

## Purpose

FitBike Customer-facing 공개 페이지가 Google, Naver 및 AI 기반 검색에서 접근하고 이해할 수 있는 실제 정보 페이지가 되도록 하는 전역 기준이다. 검색 노출이나 Rich Result는 보장하지 않는다.

## Production Domain and Canonical Policy

Production origin은 `https://fitbike.co.kr`이며 공통 site config에서 관리한다. Localhost나 preview domain을 canonical로 사용하지 않는다. Indexable detail은 현재 stable ID route에 self-referencing canonical을 둔다.

## Index / Noindex Policy

실제 공개 정보와 고유 URL이 있는 Main, Bike Selector, 활성 Model + Year Detail은 index/follow 대상이다. Admin/Login/API/OAuth consent와 query 기반 임시 결과 화면은 index 대상이 아니다. 비활성 또는 존재하지 않는 entity는 404로 응답한다.

## Metadata Standard

공개 페이지는 visible content와 일치하는 고유 title과 description을 제공한다. Root는 `metadataBase`, title template, application name, Open Graph, Twitter, robots 기본값을 제공한다. 숨은 keyword, doorway copy, 존재하지 않는 규격이나 설명은 만들지 않는다.

검색엔진이 한글 서비스명과 영문 표기를 같은 entity로 이해할 수 있도록 공개 site name은 `핏바이크`, alternate name은 `FitBike`로 정의한다. Home의 title, description, H1 주변 visible copy는 `핏바이크`와 서비스 핵심 주제인 `오토바이 부품 규격·정비 관리`를 자연스럽게 함께 제공한다. 개별 페이지는 검색어 반복보다 실제 사용자 질문과 답을 고유하게 표현한다.

## Dynamic Metadata and Model-Year SEO

각 활성 `bike_model_year_id`는 crawlable URL과 고유 metadata를 가진다. Title과 H1은 실제 Brand, Model, Year Range를 포함한다. Description은 실제로 존재하는 spec만 선택적으로 포함한다. 모델·연식·특징·변경·기본 부품 규격은 초기 server-rendered HTML에 포함하고 Product/Gallery만 deferred 처리한다. 연식 navigation은 실제 anchor URL을 사용한다.

## Sitemap Policy

Sitemap은 `/`, `/bike-selector`, `/tire-models/maxxis`, `/battery-products/poweroad`, `/contents`, 활성 Model-Year URL과 공개 Content Detail URL을 포함한다. Model-Year와 Content는 실제 `updated_at`을 `lastModified`로 사용하며 요청 시각을 임의로 사용하지 않는다. 현재 규모에서는 단일 sitemap을 사용하고 존재하지 않거나 비활성인 ID를 생성하지 않는다. `/sitemap.xml`은 Runtime DB 결과를 300초 CDN response cache로 제공한다.

신규 Content 발견을 돕기 위해 `/rss.xml`은 최신 공개 콘텐츠의 제목, canonical URL, 발행일과 본문 텍스트를 제공한다. `/contents`와 Content Detail metadata는 이 Feed를 `application/rss+xml` alternate로 연결한다. Sitemap과 RSS는 네이버 서치어드바이저에 별도로 제출해야 하며, 구현만으로 색인이나 상위 노출을 보장하지 않는다.

## Robots Policy

Admin과 API는 robots에서 제외하되 robots를 보안 수단으로 간주하지 않는다. Googlebot, Yeti 및 일반 crawler가 공개 페이지와 static asset에 접근할 수 있어야 하며 production sitemap URL을 제공한다.

## Structured Data Policy

JSON-LD와 화면에 표시되는 실제 데이터만 사용한다. DB 문자열은 `<`를 Unicode escape해 serialize한다. Root는 Organization과 WebSite를 사용한다. 판매 조건·리뷰·평점이 없는 Model-Year 정보 페이지는 WebPage를 사용한다. Motorcycle은 Product의 하위 유형으로 Google 제품 스니펫 검사를 유발하므로, 정보 페이지에 판매 조건을 임의 생성하거나 Motorcycle을 출력하지 않는다. BreadcrumbList는 실제 visible breadcrumb navigation이 구현된 경우에만 사용한다. Offer, price, availability, review, rating, sameAs는 검증된 visible data가 없으면 생성하지 않는다.

Content Detail은 Article의 발행일·수정일을 metadata와 JSON-LD에 제공한다. 화면에는 사용자가 최초 등록 시점을 명확히 이해할 수 있도록 `등록일`로 발행일만 표시하고 수정일은 노출하지 않는다. BreadcrumbList의 단계와 이름은 화면의 breadcrumb navigation과 일치해야 한다. 네이버 검색 결과 가독성을 위해 Content description은 의미를 유지하는 범위에서 공백을 정규화하고 80자 이내로 제한한다.

## Image SEO and Internal Linking

대표 이미지는 Brand/Model/Year 기반의 간결한 alt를 사용한다. Placeholder를 실제 모델 이미지로 표현하지 않는다. OG image에는 absolute public URL만 사용한다. Model-Year 연식 링크, 실제 활성 모델을 보여주는 Brand/Model directory card, Home의 Content Gate와 브랜드 상품 Gate, `/contents`의 Content card는 crawler가 탐색 가능한 내부 링크다. 실제 Brand/Model directory가 없으면 SEO용 빈 page를 만들지 않는다.

## SEO-critical SSR and Performance

Brand, Model, Year, model features, major changes와 기본 fitment spec은 server-rendered HTML에 포함한다. SEO를 이유로 모든 Product를 core payload에 넣지 않는다. 대표 이미지 비율 영역을 확보하고 하단 Product 영역은 deferred loading을 유지해 LCP, CLS와 JS 비용을 관리한다.

공개 Tire/Battery Product Detail은 상품명, 실제 저장 규격, 가격(있는 경우), 호환 정보 요약을 최초 server-rendered HTML에 제공한다. 동일 서버 조회 결과를 Client Query의 initial data로 재사용해 metadata, JSON-LD, visible content가 같은 상품 상태를 설명하도록 한다. Product Detail은 활성 상품만 index하며 sitemap의 stable ID URL, self-canonical, 실제 화면과 일치하는 BreadcrumbList를 함께 제공한다.

타이어 모델의 특징·여러 판매 규격을 소개하는 페이지는 `CollectionPage`로 표현한다. 개별 Tire/Battery SKU는 실제 화면에 표시되는 양수의 유한한 가격과 판매 URL이 모두 있을 때만 `Product`와 `Offer`를 제공하며, 판매 조건이 없으면 `WebPage`로 표현한다. 이 경우에도 페이지의 index/canonical과 BreadcrumbList는 유지한다. 규격별 가격을 하나의 `AggregateOffer`로 합치거나 실제 없는 리뷰·평점·재고·배송·반품 정책을 오류 해소용으로 생성하지 않는다.

## Google, Naver and AI / GEO

Robots, sitemap, canonical과 semantic HTML을 일관되게 제공한다. AI 전용 schema, hidden content, fake FAQ, 자동 생성 설명, keyword stuffing을 만들지 않는다. GEO는 명확한 entity, 신뢰 가능한 DB 데이터, semantic heading, textual spec과 crawlable link를 기반으로 한다.

## Validation and Future Page Rule

공개 페이지 변경 시 metadata, canonical, robots, sitemap 포함 여부, HTTP status, heading, alt, JSON-LD syntax와 visible content 일치를 확인한다. 모든 신규 Customer-facing 공개 페이지는 구현 전에 이 문서를 확인하고 index 여부를 명시한다.
# Service-shop explorer

`/shops` is an indexable nationwide directory with self-canonical `/shops`. Query-driven search and map viewport results are API-only and are not separate indexable pages. Visible copy must not state that a shop is currently open or that an unverified service is available.
