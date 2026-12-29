# 은하 암흑 물질 · 내부 항성 탄생 · 다파장 관측 업그레이드 계획

은하마다 NFW 암흑 물질 헤일로를 부여해 항성들이 고속 회전과 은하 병합 속에서도 흩어지지 않고 안정적으로 공전하도록 개선하고, 나선팔과 병합 충격파에서 새로운 별이 탄생하는 항성 생성 엔진과 5가지 천체물리 다파장 관측 모드, 은하군 대량 생성 안정화를 추가합니다.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> 아래 3가지 핵심 설계 사항은 사전 질의에서 확정된 선택을 기준으로 구현되며, 검토 후 즉시 반영할 수 있습니다.

- **Confirmed Decision 1 — 암흑 물질 시각화 방식**: **은하별 NFW 헤일로 반경 와이어프레임 링 표시** (각 은하의 중심 핵 반경과 비리얼 헤일로 반경을 다중 축 와이어프레임 링으로 정밀 표시하며 하단/설정 토글로 켜고 끕니다).
- **Confirmed Decision 2 — 은하 내부 별 생성 방식**: **나선팔·병합 충격파 자동 탄생 + 인스펙터 수동 생성 버튼** (분자 가스량을 보유한 은하의 나선팔과 근접 병합 충격파 영역에서 젊은 O·B형 항성이 자동 탄생하며, 은하 인스펙터에서 수동으로 폭발적 별 생성을 촉발할 수 있습니다).
- **Confirmed Decision 3 — 다파장 관측 전환 방식**: **설정 내 파장별 버튼 토글** (상단 `설정` 버튼으로 열리는 설정 패널에서 가시광선·적외선·자외선·X선·전파/Hα 5개 파장을 버튼 토글로 즉시 전환합니다).

---

## 1. Overview & Core Concept

- **What It Does**:
  - **NFW 암흑 물질 헤일로 물리**: 각 은하에 항성 총질량의 수 배에 달하는 NFW(Navarro–Frenk–White) 프로파일 암흑 물질 헤일로를 결합해 평탄한 은하 회전 곡선과 중력 속박을 구현하여 별이 바깥으로 흩어지는 현상을 방지합니다.
  - **은하 내부 별 생성(Star Formation)**: 은하마다 가스 보유량과 항성 생성률을 추적해 나선팔 밀도파 및 은하 병합 근접 통과 시 젊은 고온 항성을 자동 생성하고, 사용자가 선택한 은하에서도 수동으로 별 탄생을 촉발할 수 있습니다.
  - **은하당 별 개수 대폭 확장 및 은하군 생성 보완**: 전체 항성 버퍼와 은하당 기본 항성 수를 확장하고, 은하·은하군 추가 시 총 용량에 근접하더라도 먼 배경 은하의 여유 항성만 선별 정리하여 새로 생성되는 은하나 은하군이 100% 정상 생성되도록 보장합니다.
  - **다파장 천문 관측(Multi-Wavelength)**: 가시광선, 적외선, 자외선, X선, 전파(Hα) 5개 파장 대역의 물리적 방출 특성에 맞춰 셰이더 수준에서 즉시 별과 은하, 필라멘트 색채를 전환합니다.
- **Target Audience / Persona**: 은하 역학, 암흑 물질 헤일로의 궤도 안정화 효과, 별 탄생과 다파장 천체 관측의 차이를 인터랙티브 3D 환경에서 직접 실험하고 편집하려는 사용자.
- **Key Value**: 별이 흩어지지 않는 현실적인 은하 동역학과 고밀도 은하군 배치, 다파장 관측·항성 탄생 실험이 하나의 통합 3D 우주에서 끊김 없이 작동합니다.

---

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. **암흑 물질 헤일로 확인**: 하단 컨트롤 바의 `암흑 물질` 토글(또는 `설정` 패널)을 켜면 각 은하를 둘러싼 인디고·바이올렛 NFW 헤일로 반경 와이어프레임 링이 즉시 나타나며 은하의 실제 중력 경계를 확인할 수 있습니다.
  2. **은하 내부 별 생성 관찰 및 수동 촉발**: 나선팔이나 병합 중인 은하를 확대하면 푸른 O·B형 신생 별들이 가스 영역에서 탄생하는 모습을 볼 수 있고, 은하를 클릭해 좌측 인스펙터의 `별 생성 촉발` 버튼을 누르면 즉시 신생 성단이 형성됩니다.
  3. **고밀도 은하 및 은하군 자유 배치**: `펜 배치`에서 `나선은하`, `타원은하`, `은하군`을 선택해 여러 번 반복 배치해도 매번 풍부한 항성을 지닌 실제 은하들이 누락 없이 생성됩니다.
  4. **다파장 설정 전환**: 상단 텔레메트리 바의 `설정` 버튼을 열어 `가시광선 / 적외선 / 자외선 / X선 / 전파·Hα` 버튼을 토글하면 전체 우주의 항성·강착원반·필라멘트·성간 가스 가시화가 0ms 지연으로 해당 파장에 맞게 재해석됩니다.
- **Visual Identity & Theme**:
  - *Aesthetic Direction*: 천문 관측소 정밀 텔레메트리 콘솔(Deep Space Observatory Console).
  - *Color Palette & Mood*: Deep Space Obsidian(`#04060B`) 바탕(60%), 슬레이트 패널(`#0B0F19`, `#1E293B` 1px 헤어라인 보더, 30%), 캘리브레이션 사이언(`#38BDF8`), 항성 생성/에너지 앰버(`#F59E0B`), 암흑 물질 인디고(`#818CF8`) 포인트(10%). WebGL 성능 보호를 위해 오버레이 패널에는 `backdrop-filter`를 사용하지 않으며 정적 표식을 유지합니다.
  - *Typography & Hierarchy*: `Outfit` + `Noto Sans KR` 헤딩/본문, 모든 수치·좌표·질량·가스량·적색편이·파장 대역 표시에 `JetBrains Mono` (`tabular-nums`) 적용.
  - *Component Styling & Layout*: 상단 1행 텔레메트리 헤더(`설정` 버튼 추가), 선택 천체용 좌측 인스펙터(은하 암흑 물질 질량 조절 + `별 생성 촉발` 버튼), 중앙 100% 개방 3D 뷰포트, 하단 중앙 접이식 컨트롤 독(`암흑 물질` 토글 + 기존 타임라인·펜·우주 팽창 제어).
- **Interactive Feedback & Motion**:
  - 파장 전환, 암흑 물질 링 표시, 별 생성 촉발 모두 100ms 이내 즉각 반영되며 카메라 이동과 줌은 `THREE.MathUtils.damp`로 부드럽게 감쇠됩니다.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — 암흑 물질 중력장 모델 (NFW 프로파일 해석적 헤일로 vs. 수만 개 비발광 입자 N² 계산)**
  - *Chosen Approach*: 각 은하에 NFW 헤일로 파라미터(`darkMatterMass`, `haloRadius`, `haloConcentration`)를 저장해 모든 항성 가속도와 초기 공전 속도 계산에 직접 반영합니다.
  - *Why*: 수만 개의 비발광 암흑 물질 입자로 GPU·CPU 예산을 소모하지 않으면서도 정확한 평탄 회전 곡선과 은하 병합 시 조석 꼬리 안정성을 실시간 60fps로 달성할 수 있습니다.
  - *Alternatives Considered*: 암흑 물질 전용 N-body 입자 수천 개를 추가하는 방식은 직접 $N^2$ 연산량과 메모리 부담을 급증시켜 가시 항성 수를 오히려 줄이게 됩니다.
- **Decision 2 — 은하군/은하 생성 용량 고갈 방지 전략**
  - *Chosen Approach*: 전체 항성 버퍼 상한을 24,000개로 확장(은하당 기본 항성 수도 상향)하고, 새 은하나 은하군 생성 전에 `ensureStarCapacity` 루틴이 필요량을 확보하여 용량 한계에 도달하더라도 **가장 먼 배경 은하의 외곽 여유 항성만 균등 간벌**하고 새 은하는 항상 완전한 항성 수로 생성합니다.
  - *Why*: 기존처럼 상한 도달 시 루프가 `break` 되어 핵(1개 별)만 남는 빈 은하가 생기거나 은하군 생성이 갑자기 멈추는 문제를 원천 차단합니다.
- **Decision 3 — 다파장 관측(5파장) 렌더링 구조**
  - *Chosen Approach*: GPU 통합 항성 포인트 클라우드 버퍼에 `aSize`와 더불어 온도·별 탄생/밀집도·천체 유형 속성을 전달하고 `uWavelengthMode` 유니폼으로 프래그먼트 셰이더에서 파장별 플랑크/방출 가중치 및 의사 색채를 계산합니다.
  - *Why*: 수만 개 별을 CPU에서 매 프레임 재색칠하지 않고도 설정 버튼 클릭 즉시 전체 우주 거대구조와 근접 항성 표면·강착원반이 동시에 파장 전환됩니다.

---

## 4. Technical Architecture & Data Strategy

- **Architecture & Component Diagram**:

```
┌──────────────────────────────────────────────────────────────────────┐
│                       React HUD & Settings Layer                     │
│  TopTelemetryBar (설정 버튼) · SettingsModal (5파장 토글, 암흑물질)  │
│  InspectorPanel (NFW 질량 편집, 별 생성 촉발) · BottomControlDock    │
└───────────────────────────────────┬──────────────────────────────────┘
                                    │ State & Command Dispatch
                                    ▼
┌──────────────────────────────────────────────────────────────────────┐
│                     Unified Universe Simulation Engine               │
│  ┌───────────────────────────┐   ┌────────────────────────────────┐  │
│  │ Galaxy NFW Dark Matter    │   │ Star Formation & Burst Engine  │  │
│  │ Enclosed Mass M_DM(<r)    │──▶│ Spiral Wave + Merger Shockwave │  │
│  │ Flat Rotation Equilibrium │   │ + Manual Starburst Spawner     │  │
│  └───────────────────────────┘   └────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │ Capacity-Guarded Galaxy & Group Spawner (24,000 Stars Budget)  │  │
│  └────────────────────────────────────────────────────────────────┘  │
└───────────────────────────────────┬──────────────────────────────────┘
                                    │ Float32 Buffers & Uniforms
                                    ▼
┌──────────────────────────────────────────────────────────────────────┐
│                      Three.js WebGL2 Viewport                        │
│  Unified Star Cloud (Wavelength Shader) · NFW Dark Matter Halo Rings │
│  Close-Range Photospheres / Accretion Disks · Cosmic Web Filaments   │
└──────────────────────────────────────────────────────────────────────┘
```

- **Data Model & State**:
  - `GalaxyEntity`: `darkMatterMass`, `haloRadius`, `haloConcentration`, `gasReserve`, `starFormationRate`, `autoStarFormation` 필드 추가.
  - `StarEntity`: `birthTime` 또는 `isNewlyFormed` 플래그로 갓 태어난 신생 항성(UV/IR/전파 Hα 강조 대상)을 구분.
  - `WavelengthBand`: `'optical' | 'infrared' | 'ultraviolet' | 'xray' | 'radio'` 상태와 `showDarkMatter: boolean` 시각화 토글 상태 추가.
- **Interactive Component & State Mapping**:
  - `SettingsModal` (신규 또는 `SaveLoadModal` 확장): 5개 파장 토글 버튼, `암흑 물질 헤일로 표시` 토글, `자동 별 생성` 토글.
  - `BottomControlDock`: 기존 `우주 팽창` 옆 또는 도구 줄에 `암흑 물질` 빠른 토글 버튼 배치.
  - `InspectorPanel`: 은하 선택 시 암흑 물질 질량/헤일로 반경 정보, 가스 잔량 표시, `별 생성 촉발` 액션 버튼 및 NFW 질량 배율 조정 제공.
