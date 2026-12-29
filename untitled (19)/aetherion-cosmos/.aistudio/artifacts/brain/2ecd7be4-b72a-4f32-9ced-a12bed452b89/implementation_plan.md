# Aetherion Cosmos v2: 단일 통합 N² 중력 우주 시뮬레이터 구현 계획

레이어 전환이나 가짜 장식 입자 없이, **거대구조의 모든 점이 실제 은하이고 은하의 모든 점이 서로 중력으로 상호작용하는 실제 항성인 단일 통합 3D 우주**로 재구축합니다. 사용자는 **항성·구상성단·산개성단·은하·은하군** 등 다양한 펜 도구와 **두께·밀도 세부 설정**을 조절해 무작위 항성·천체를 직접 그려 넣을 수 있으며, 자동 명명된 모든 은하·성단·항성 하나하나를 클릭해 이름과 물리량을 직접 편집할 수 있습니다.

## User Review & Critical Decisions

> [!IMPORTANT]
> 1단계 질의와 계획 수정을 통해 확정된 최종 설계 사양입니다. 승인해 주시면 즉시 구현을 진행합니다.

- **항성 간 직접 중력 ($O(N^2)$)**: 은하와 성단을 이루는 모든 별은 장식 이펙트가 아니라 **직접 $O(N^2)$ Velocity-Verlet 중력 연산**으로 서로 끌어당기며 정밀 궤도와 은하 자전·조석 꼬리·합병을 형성합니다.
- **보로노이·젤도비치 거대구조**: 3D 보로노이(Voronoi) 공동 경계 능선과 젤도비치(Zel'dovich) 밀도 요동으로 복잡하면서도 질서정연한 실제 우주 거미줄 망을 생성하며, 거대구조를 이루는 모든 점은 실제 항성들을 품은 **실제 은하**입니다.
- **노-팝핑(No-Popping) 연속 스크롤 줌**: 확대 시 갑자기 생성되거나 축소 시 숨기지 않고, 단일 3D 좌표계 위에서 마우스 스크롤(`zoomToCursor`)만으로 거대구조 ↔ 은하 ↔ 개별 항성을 끊김 없이 자유롭게 드나듭니다.
- **다양한 펜 도구 & 세부 설정**: 펜 종류로 **단일 항성, 행성계, 블랙홀, 산개성단, 구상성단, 나선은하, 타원은하, 은하군**을 제공하며, **펜 세부 항목(두께/반경, 항성 밀도, 속도 분산)** 을 조절해 드래그·클릭 시 내부 항성이 천체물리 분포에 따라 무작위로 생성됩니다.
- **자동 명명 & 개별 편집 인스펙터**: 생성되는 은하·성단 이름(예: `Andromeda-3`, `Omega-C2`)에 맞춰 소속 항성 이름(예: `Andromeda-3 #014`, `Omega-C2 #07`)이 자동 부여되며, 어떤 은하·항성이든 클릭하면 인스펙터에서 **이름, 질량, 표면 온도(K), 속도(vx, vy, vz), 위치, 진화 단계**를 즉시 수정할 수 있습니다.

---

## 1. Overview & Core Concept

- **What It Does**:
  - 우주 거대구조의 필라멘트와 초은하단을 구성하는 수십~백여 개의 점은 모두 **실제 은하**이며, 각 은하와 성단은 수십~수백 개의 **실제 항성**으로 이루어져 있습니다.
  - 거대구조에서 스크롤을 당겨 임의의 은하로 들어가면 가려졌던 레이어가 뜨는 것이 아니라, 멀리서 그 은하를 빛내던 **바로 그 실제 항성들**이 시야에 크게 다가오며 $N^2$ 중력 상호작용을 펼칩니다.
  - 펜 배치 도구를 통해 항성부터 구상성단·산개성단·은하·은하군까지 붓으로 그리듯 공간에 흩뿌리며, 펜 두께와 밀도를 바꿔 원하는 규모와 밀집도의 천체를 실시간으로 창조할 수 있습니다.
- **Key Value**: 미시적 항성 진화부터 거시적 우주 거대구조까지 단일 물리 모델로 일관되게 통합하면서도, 모든 개별 별과 은하를 내 손으로 직접 조각하고 이름을 붙여 편집할 수 있습니다.

---

## 2. User Experience & Visual Design

### Key User Flows
1. **단일 통합 우주 탐험 (거대구조 → 은하 → 개별 항성)**:
   - 시작 시 중앙에서는 **나선은하와 왜소은하가 실제 $N^2$ 중력으로 충돌·병합**하고 있으며, 주변 광대한 공간에는 **보로노이·젤도비치 거대구조를 이루는 실제 은하망**이 입체적으로 펼쳐져 있습니다.
   - 어느 은하 위에서든 마우스 휠을 스크롤하면(`zoomToCursor`) 해당 은하의 원반과 개별 항성들 사이로 부드럽게 진입하며, 뒤로 스크롤하면 별들이 모여 은하와 거대구조 필라멘트를 이루는 모습이 단절 없이 이어집니다.
2. **펜 배치 & 펜 세부 항목(두께·밀도) 제어**:
   - 하단 도크에서 **펜 배치**를 선택하면 하단 도크 바로 위에 컴팩트한 **펜 세부 항목 바**가 열립니다(중앙 3D 뷰포트를 가리지 않는 저프로파일 설계).
   - *펜 종류*: `단일 항성`, `행성계`, `블랙홀`, `산개성단`, `구상성단`, `나선은하`, `타원은하`, `은하군`.
   - *펜 세부 슬라이더*:
     - **펜 두께 (Radius / Spread)**: 3D 공간 조준 링 크기가 슬라이더에 맞춰 실시간으로 커지거나 작아지며, 성단·은하·드래그 브러시 반경을 결정합니다.
     - **생성 밀도 (Star Density)**: 한 번의 클릭/스트로크 또는 은하·성단 내에 무작위로 생성되는 항성 개수와 밀집도를 조절합니다.
     - **초기 난류/분산 (Velocity Dispersion)**: 성단/은하 내 별들의 무작위 속도 요동 폭을 조절합니다.
   - 캔버스를 클릭하거나 펜처럼 드래그하면 해당 두께 범위 안에 분광형(O~M)과 질량이 무작위로 분포된 항성들이 궤도 속도와 함께 생성되며, 은하/성단 이름이 자동 생성되어 소속 항성들의 이름 접두사로 자동 상속됩니다.
3. **개별 은하·항성 선택 및 직접 편집 (Inspector)**:
   - **항성 클릭**: 별 이름(수정 가능), 소속 은하/성단, 질량($M_\odot$), 표면 온도($\text{K}$ / 분광형 프리셋), 3축 속도($v_x, v_y, v_z$), 3축 좌표, 진화 단계(`주계열성`, `적색거성`, `초신성`, `백색왜성`, `중성자별`, `블랙홀`)를 즉시 변경합니다.
   - **은하 클릭**: 은하 이름(수정 가능 — 변경 시 소속 항성 접두사 일괄 갱신 옵션 포함), 총 질량 배율, 3축 이동 속도, 위치, 소속 항성 목록/개수를 확인하고 편집하거나 내부로 줌인합니다.
4. **유튜브형 타임라인 & 암흑 에너지 우주 팽창**:
   - 하단 유튜브형 타임라인 스크러버(재생/역재생/일시정지/배속/드래그 시크)와 우주 팽창 토글(암흑 에너지 $\Omega_\Lambda$)로 전 우주의 진화를 앞뒤로 자유롭게 탐색합니다.

### Visual Identity & Theme
- **Aesthetic Direction**: 정밀 천체물리 관측소 — 깊은 흑요석 우주 배경(`#04060B`), HDR `UnrealBloomPass` 광채, 플랑크 흑체 온도 기반 항성 광구 셰이더, 블랙홀 강착원반 & 중력렌즈 셰이더, `Outfit` + `JetBrains Mono` 탭률러 텔레메트리.
- **Viewport Protection**: 모든 컨트롤은 하단 접이식 도크(중앙 정렬)와 좌측 상단 최소 헤더, 선택 시에만 열리는 경량 인스펙터로 제한해 중앙 3D 우주가 100% 개방됩니다.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: 계층적 $O(N^2)$ 직접 중력 + 단일 통합 항성 좌표계**
  - *Chosen Approach*: 우주의 모든 항성(수천 개)을 숨김 없이 단일 3D 좌표 배열에 두고 함께 렌더링합니다. 현재 포커스/인접 은하군의 수백 개 항성(최대 ~700개)은 매 프레임 **완전한 직접 $O(N^2)$ Velocity-Verlet 쌍별 중력 적분**을 수행하고, 원거리 거대구조 은하들은 은하 간 $O(M^2)$ 중력 + 내부 항성 궤도 운동을 유지하다가 카메라가 다가가면 해당 은하의 별들이 자동으로 직접 $O(N^2)$ 활성 풀로 전환됩니다.
  - *Why*: 팝핑이나 숨김 없이 거대구조의 모든 은하와 그 안의 모든 별을 실제 객체로 유지하면서도 브라우저 60fps와 수백 개 항성의 정밀 $N^2$ 역학을 동시에 보장합니다.

- **Decision 2: 3D 보로노이 능선 + 젤도비치 변위장 거대구조**
  - *Chosen Approach*: 3D 공간에 균등 계층화된 ~28개 공동(Void) 시드 간 거리($d_2 - d_1$, $d_3 - d_2$)를 계산해 공동들이 만나는 필라멘트 능선과 초은하단 교차점에 ~95개 실제 은하를 배치하고, 부드러운 변위장으로 자연스러운 우주망 곡률을 부여합니다.
  - *Why*: 거대한 빈 공동들을 질서정연하게 둘러싼 복잡하고 사실적인 거미줄 형태의 우주 거대구조를 형성합니다.

- **Decision 3: 천체 유형별 자동 명명 계층 (`은하/성단명 → 항성명`)**
  - *Chosen Approach*: `ClusterRegistry` / `GalaxyEntity`에 카탈로그 기반 이름 생성기(예: 은하 `NGC-408`, `Andromeda-2`, 구상성단 `Omega-GC3`, 산개성단 `Hyades-OC5`)를 두고, 생성 시 부여된 이름을 소속 `StarEntity.name`의 접두사(`Omega-GC3 #012`)로 자동 연결하며, 인스펙터에서 자유롭게 개명할 수 있습니다.
  - *Why*: 수백~수천 개의 별이 생성되더라도 어떤 은하나 성단에 속한 별인지 직관적으로 식별하고 개별 관리할 수 있습니다.

---

## 4. Technical Architecture & Data Strategy

### Architecture & Component Diagram

```
┌───────────────────────────────────────────────────────────────────────────┐
│                          React UI & HUD Layer                             │
│  ┌──────────────────────┐  ┌───────────────────────────────────────────┐  │
│  │ Top Telemetry Bar    │  │ Editable Object Inspector (Star / Galaxy) │  │
│  │ · Scale / Distance   │  │ · Editable Name (Auto-Prefix Sync)        │  │
│  │ · Active N² Stars    │  │ · Mass / Temp(K) / Spectral / Stage       │  │
│  │ · Presets / Save     │  │ · Pos(X,Y,Z) & Vel(Vx,Vy,Vz) Inputs       │  │
│  └──────────┬───────────┘  └─────────────────────┬─────────────────────┘  │
│             │    ┌───────────────────────────────┴─────────────────────┐  │
│             │    │ Collapsible Bottom Dock + Pen Detail Bar            │  │
│             │    │ · YouTube Timeline Scrubber / Reverse / Speed       │  │
│             │    │ · Pen Type (Star/Globular/Open/Galaxy/Group)        │  │
│             │    │ · Pen Thickness & Star Density Sliders / Expansion  │  │
│             │    └───────────────────────────────┬─────────────────────┘  │
└─────────────┼────────────────────────────────────┼────────────────────────┘
              │                                    │
┌─────────────▼────────────────────────────────────▼────────────────────────┐
│            Unified Single-World Physics & Timeline Engine                 │
│  ┌─────────────────────────────────────────────────────────────────────┐  │
│  │ Unified Entity Store: Galaxies[] + Clusters[] + Stars[]             │  │
│  │ · Voronoi + Zel'dovich Cosmic Web (Every Node = Real Galaxy)        │  │
│  │ · Direct O(N²) Star-to-Star Gravity (Active Focal Cluster Pool)     │  │
│  │ · Randomized Pen Spawner (Thickness, Density, Virial Orbits, Names) │  │
│  │ · Friedmann Dark Energy Expansion a(t) + Timeline Keyframes         │  │
│  └───────────────────────────────┬─────────────────────────────────────┘  │
└──────────────────────────────────┼────────────────────────────────────────┘
                                   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│               Unified Three.js WebGL2 Renderer (No Popping)               │
│  · Unified GPU Star Render Pass (Every Star Visible Across All Zooms)     │
│  · Close-Range Photosphere, Accretion Disk, Lensing Ring & Planets        │
│  · OrbitControls (zoomToCursor = true) + Dynamic 3D Brush Thickness Ring  │
│  · EffectComposer + UnrealBloomPass (GPU) / Software-GL Safe Pacing       │
└───────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State
- **`PenConfig`**: `brushType` (`single_star`, `planetary_system`, `black_hole`, `open_cluster`, `globular_cluster`, `spiral_galaxy`, `elliptical_galaxy`, `galaxy_group`), `thickness` (반경/두께), `density` (항성 생성 밀도/개수), `dispersion` (속도 분산).
- **`GalaxyEntity`**: `id, name, galaxyType, x, y, z, vx, vy, vz, mass, radius, spinAxis, colorTint, starCount`.
- **`StarEntity`**: `id, galaxyId, clusterName, name, x, y, z, vx, vy, vz, mass, radius, temperature, spectralClass, age, lifespan, stage, colorHex, planets[], trail[]`.
- **`TimelineKeyframe`**: 통합된 `galaxies` + `stars` 상태(위치, 속도, 질량, 온도, 이름, 진화 단계, 척도인자 $a(t)$)를 저장해 유튜브형 스크러빙 및 역재생 보장.

### Interactive Component & State Mapping
- **펜 배치 & 세부 설정**:
  - `thickness` 슬라이더 변경 → 3D 뷰포트의 조준 링 반경이 즉시 커지고, 다음 클릭·드래그로 생성되는 성단/은하/브러시 반경에 반영됨.
  - `density` 슬라이더 변경 → 펜 1회 배치 시 무작위로 생성되는 항성 수(예: 성단 15~180개, 은하 40~320개)가 실시간 반영됨.
  - 드래그 스트로크 → 스트로크 궤적을 따라 무작위 분광형·위치·속도의 항성들이 연속 생성되며 즉각 $N^2$ 중력장에 합류함.
- **개별 천체 인스펙터**:
  - 항성 선택 시 이름, 질량, 온도(K), 속도(vx, vy, vz), 위치(x, y, z), 진화 단계를 직접 수정 가능.
  - 은하 선택 시 은하 이름(수정 시 소속 항성 접두사 갱신 선택 가능), 은하 속도, 질량 배율 수정 및 '내부로 줌인' 실행 가능.
