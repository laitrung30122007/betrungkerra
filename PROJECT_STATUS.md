# GENESIS: Living World Simulator — Project Status

Cập nhật lần cuối: 2026-12-18

## 1. Nền tảng cốt lõi đã hoàn thành (9 giai đoạn ban đầu)

- Thế giới lưới 2D (`128×128`), 6 loại địa hình (`Biển sâu`, `Nước nông`, `Cát / Đất bằng`, `Đồng cỏ`, `Rừng`, `Núi đá`), camera pan/zoom & theo dõi NPC.
- Picking cá nhân, danh sách chồng lấn, chọn cụm zoom xa, bảng hồ sơ NPC chi tiết.
- 5 chỉ số bẩm sinh có di truyền (`Sức mạnh, Tốc độ, Trí tuệ, Thích nghi, Tiềm năng`), dòng họ, cây gia đình 5 tầng, lịch sử cá nhân & nhân vật nổi bật.
- Nền văn minh (lập làng, phân công lao động, kho tài nguyên, mở rộng công trình), World Memory (`EventHistory` đa cấp + truyền thống ảnh hưởng ngược lại AI), quyền năng mở khóa theo 6 cột mốc, Save/Load (`localStorage` + JSON) và tối ưu `SpatialGrid` / off-screen LOD / staggered scan.

## 2. Chặng mở rộng chuyên sâu

### Đã hoàn thành

- **Chặng 1 — Hệ sinh thái đa loài & Sinh sản / Cân bằng quần thể**
  - Xây dựng kiến trúc `SPECIES_REGISTRY` ([species.js](file:///f:/WB/src/sim/species.js)) gồm **12 loài**: `Người` và 11 loài động vật (`Hươu, Sói, Thỏ, Cáo, Gấu, Lợn rừng, Chim, Cá, Bò, Lợn, Gà`).
  - Hỗ trợ đặc tính di chuyển riêng (`land`, `water`, `air`), chuỗi săn mồi – né tránh – phản kháng (`Lợn rừng`, `Gấu`), thuần hóa gia súc (`Bò, Lợn, Gà`) gần làng.
  - Cơ chế sinh sản động vật có **thai kỳ / ấp trứng**, **sinh theo lứa** (`litterMin..litterMax`), **cân bằng quần thể theo nguồn thức ăn & `softCap`**, và **di cư (`migrate`)** khi vùng sống cạn thức ăn.
  - Giao diện bảng **Sinh thái** (`#eco-panel`) + 11 bộ sprite pixel art riêng biệt + nút thả sinh vật cho tất cả loài.

- **Chặng 2 — Khoáng sản & Địa chất hữu hạn**
  - Xây dựng registry 6 loại khoáng sản ([minerals.js](file:///f:/WB/src/world/minerals.js)): `Đá, Than, Đồng, Sắt, Vàng, Pha lê` với trữ lượng hữu hạn, độ cứng và công dụng thực tế.
  - Phân bố tự nhiên theo địa chất (núi, chân núi, ven sông, rừng/đồng cỏ), gieo quặng hiếm khi rơi Thiên thạch và hỗ trợ cọ vẽ/xóa mỏ khoáng sản.
  - Thợ mỏ tiếp cận mỏ hữu hạn (`mineMineral`), sản lượng tỷ lệ thuận với kỹ năng Khai khoáng + bậc công cụ Đồng/Sắt + tinh luyện cùng Than; ghi nhận sự kiện khi mỏ hiếm cạn kiệt.
  - Kho tài nguyên 8 loại trong văn minh (`Lương, Gỗ, Đá, Than, Đồng, Sắt, Vàng, Pha lê`), giao thương quặng và căng thẳng cạnh tranh tài nguyên hiếm trong ngoại giao.
  - Pixel art mỏ quặng trên bản đồ, tab **Khoáng sản** trong `#eco-panel` với nút `Tìm` mỏ, tooltip ô bản đồ và Save/Load lưu toàn bộ địa tầng.

- **Chặng 3 — 9 Kỹ năng tác động thực tế, Chế tạo công cụ & Công trường xây dựng**
  - Mở rộng đủ 9 kỹ năng ([traits.js](file:///f:/WB/src/sim/traits.js)): `Sinh tồn, Săn bắt, Thu thập, Nông nghiệp, Chế tạo, Khai khoáng, Xây dựng, Thương mại, Chiến đấu`, thêm danh hiệu nổi bật cho thợ xây/chế tác/thương gia/thợ mỏ ([family.js](file:///f:/WB/src/sim/family.js)).
  - Hệ thống chế tạo công cụ 4 bậc (`Đá, Đồng, Sắt, Pha lê`) ([crafting.js](file:///f:/WB/src/sim/crafting.js)) với phẩm chất (`Thô, Tốt, Tinh xảo`) phụ thuộc kỹ năng Chế tạo, Than và Xưởng chế tác; cư dân tự trang bị công cụ tốt hơn để tăng sản lượng làm việc và sát thương.
  - Công trình xây dựng mới (`Nhà, Nông trại, Xưởng chế tác, Kho lương`) đi qua giai đoạn **công trường** (`built: false`, giàn giáo & thanh tiến độ) để `Thợ xây` (`builder`) tới dựng thực tế trên bản đồ; bổ sung nghề `Thợ chế tác` (`crafter`), phối hợp đồng minh `+15%` sát thương và lợi nhuận/XP từ kỹ năng Thương mại.

- **Chặng 4 — Nền văn minh 8 nghề hoàn chỉnh & Thương nhân vận chuyển hàng thực tế**
  - Chuẩn hóa đủ 8 nghề ([civilization.js](file:///f:/WB/src/sim/civilization.js)): `Nông dân, Thợ săn, Người thu thập, Thợ khai khoáng, Thợ chế tác, Thợ xây dựng, Thương nhân, Người bảo vệ`; `Người thu thập` linh hoạt lấy cả thực phẩm và gỗ theo nhu cầu kho, tự động migrate bản lưu `woodcutter` cũ.
  - Bổ sung công trình **Chợ giao thương** (`market`) giúp tăng sức chứa và phần thưởng giao thương.
  - **Thương nhân** (`merchant`) thực sự lấy hàng tại quê nhà, đi bộ sang thành phố đối tác trên bản đồ (vẽ tuyến nét đứt vàng + ký hiệu `$`), trao đổi hàng hóa, cải thiện ngoại giao/XP `Thương mại` và mang hàng đổi được trở về (tự quay đầu nếu bùng nổ xung đột hoặc bị chặn đường).

- **Chặng 5 — Ngoại giao 7 cấp & Xung đột / Chiến dịch / Tái thiết thực tế**
  - Nâng cấp bảng quan hệ lên 7 cấp: `Hợp tác, Thương mại, Thân thiện, Hòa bình, Căng thẳng, Đối đầu, Xung đột` với nguyên nhân biến động thực tế (giao thương, tranh chấp biên giới, chênh lệch khoáng sản, thiếu lương thực, ký ức bị tấn công).
  - Khi nổ ra chiến tranh, nền văn minh điều động `Người bảo vệ`, dựng **Tháp canh** (`tower`, `+20%` sát thương phòng thủ gần tháp), phát động chiến dịch (`campaign`), đồng minh `Hợp tác` tham chiến chi viện, lính hành quân (`march`, `⚔`) tới mặt trận và tập kích hư hại công trình đối phương.
  - Kết thúc chiến tranh qua **Hòa ước** (`resolveWarPeace`): điều chỉnh lãnh thổ thắng/thua, bồi thường tài nguyên, di cư tị nạn và kích hoạt giai đoạn **Tái thiết** (`rebuildingTimer`) đẩy mạnh thợ xây.

- **Chặng 6 — Kết nối sâu World Memory với sinh thái, cạn mỏ, chiến tranh & di sản thế hệ**
  - Mở rộng `MEMORY_DEFS` ([eventHistory.js](file:///f:/WB/src/sim/eventHistory.js)) lên 8 loại ký ức và truyền thống (`+ Tầm khoáng & Giao thương, Bảo tồn sinh thái, Kiên cố & Tái thiết, Phường hội tinh xảo`, nâng giới hạn lên 5 truyền thống/làng).
  - Tác động thực tế: cạn mỏ hiếm mở rộng tầm dò mỏ +6 ô & `+15%` khai thác + tăng thương nhân; suy giảm muông thú kích hoạt bảo tồn ngừng săn thời bình; tổn thất chiến tranh tăng `+20%` tốc độ xây dựng & dựng tháp canh; thành tựu rèn đồ tăng phẩm chất công cụ & XP chế tác/xây dựng.
  - Lưu lịch sử song phương (`warsFought`, `tradesTogether`) ảnh hưởng ngoại giao dài hạn, ghi nhận kỳ tích cá nhân/dòng họ (`recordDeed`), cộng thưởng `+12%` tốc độ học kỹ năng cho con cháu dòng họ có danh nhân, và hiển thị mục **Truyền thống đang định hình thế giới** trong `#history-panel`.

- **Chặng 7 — Save/Load v2 (auto-migrate v1), kiểm thử cân bằng dài hạn & stress-test 1.000+ thực thể**
  - Nâng cấp schema lưu trữ lên **v2** ([saveLoad.js](file:///f:/WB/src/storage/saveLoad.js), `genesis_save_v2`) với hàm `migrateSaveData` tự động đọc `genesis_save_v1` hoặc tệp `.json` v1 và nâng cấp đầy đủ khoáng sản, 12 loài, 9 kỹ năng, 8 tài nguyên, nghề nghiệp và 7 cấp ngoại giao.
  - Nâng cấp `runGenesisBenchmark` thành stress-test đa loài ở quy mô `200 / 500 / 1.000+` thực thể và bổ sung `runLongRunBalanceTest(1200)` tích hợp trực tiếp trong modal Lưu/Tải ([saveModal.js](file:///f:/WB/src/ui/saveModal.js)) và `v2BalanceChecks` ([main.js](file:///f:/WB/src/main.js)).

- **Chặng 8 — 4 Mùa & Thời tiết, Hàng hải / Cầu gỗ, Lớp bản đồ, Dịch bệnh / Y tế, Văn hóa & Kỳ quan**
  - **4 Mùa & Thời tiết động** ([climate.js](file:///f:/WB/src/sim/climate.js)): Giữ nguyên 1 năm = 30 ngày (`Xuân/Hạ/Thu/Đông`), 5 trạng thái thời tiết (`Nắng đẹp, Mưa rào, Bão gió, Tuyết rơi, Sương mù`) ảnh hưởng tốc độ mọc lại lương thực (`WorldMap.regrowFood`), tốc độ di chuyển, di cư theo mùa của chim/hươu, tích trữ kho lương mùa thu và áp lực giao thương / xung đột mùa đông; hiệu ứng sắc thái mùa & hạt mưa/tuyết/sương trên canvas.
  - **Hàng hải, Thuyền đánh cá & Cầu gỗ**: Lớp `bridges` trên `WorldMap`, công trình **Bến cảng** (`dock`) và **Cầu gỗ** (`bridge`), nghề **Ngư dân** (`fisher`), cơ chế đi thuyền (`inBoat`) cho ngư dân/thương nhân/quân đội khi có bến cảng.
  - **Bản đồ phủ lớp (Map Overlays / Lens)**: Thanh `#overlay-bar` góc dưới phải chuyển nhanh 5 chế độ (`Mặc định, Lãnh thổ, Lương thực, Khoáng sản, Nguy hiểm`) dùng heatmap canvas đệm cache (`0.35s`).
  - **Dịch bệnh, Y tế & Tuổi thọ**: Cơ chế lây nhiễm/miễn dịch tự nhiên khi quá tải hoặc thiếu lương thực, công trình **Trạm y tế** (`clinic`), nghề **Thầy thuốc** (`healer`), và truyền thống **Vệ sinh & Y học** (`hygiene_medicine`, 9 loại ký ức trong [eventHistory.js](file:///f:/WB/src/sim/eventHistory.js)).
  - **Văn hóa / Tín ngưỡng & Kỳ quan** ([culture.js](file:///f:/WB/src/sim/culture.js)): 5 bản sắc văn hóa rút ra từ truyền thống/chủ hướng/thiên thạch (`Tôn sùng Pha lê, Hiếu chiến Vinh quang, Thương bang Hải cảng, Nông nghiệp & Sinh thái, Y Dược & Trường Thọ`), mỗi bản sắc có **Kỳ quan** riêng tốn `Vàng + Pha lê + Đá + Gỗ` (ưu tiên xếp hàng khi đủ tài nguyên).
  - **Save/Load v3**: Nâng cấp lên `genesis_save_v3` tự động migrate `v1`/`v2`, lưu cầu gỗ, mùa/thời tiết, trạng thái thuyền/dịch bệnh và văn hóa/kỳ quan.

- **Chặng 9 — Nâng cấp đồ họa độ phân giải cao (`TILE_SIZE = 16`) & tiến trình Lều → Nhà gỗ → Nhà đá**
  - Tăng `TILE_SIZE` từ `8` lên `16` ([sprites.js](file:///f:/WB/src/render/sprites.js), canvas nền + lớp tán cây `2048×2048`), bỏ ép `image-rendering: pixelated` và bật smoothing khi zoom xa để địa hình mịn, tự nhiên hơn với bờ biển bọt nước, mép cát hòa trộn, núi tuyết nhiều lớp và cầu gỗ xoay theo hướng.
  - Tách lớp tán cây `treeCanvas` vẽ **cây lớn vượt 1 ô** (cây sồi & cây thông kèm bóng đổ, quả đỏ); nâng cấp **sprite 16×16 có viền tối** cho cả người và 11 loài động vật, kèm **phụ kiện nghề nghiệp** (mũ bảo vệ/khiên, nón lá, đèn thợ mỏ, mũ thầy thuốc, túi thương nhân).
  - Công trình lớn vượt 1 ô (`22–44px`) và **Y-sort chung với thực thể** để người đi tự nhiên sau mái nhà/trước cửa; thêm tiến trình kiến trúc `building.level`: **Lều (`lv.1`) → Nhà gỗ (`lv.2`) → Nhà đá gỗ (`lv.3`)** (cả Hội quán thủ lĩnh và nhà dân), hiển thị thống kê chi tiết trong bảng `Văn minh`.
  - Tinh chỉnh theo phong cách WorldBox: công trình **3/4 có viền tối** (nhà gỗ tường vữa + khung gỗ + ống khói đá xen kẽ trái/phải + cửa sổ gác mái, hội quán/tòa thành 2 cánh đối xứng kèm tháp trung tâm, xưởng mái vòm đá tròn rực sáng, bến cảng có hải đăng đá & nhà thuyền, đường đất nối các nhà về trung tâm), **bố cục làng tách khoảng cách** (`minDist = 3.0`, fallback `2.2` để không dính sát thành hàng), **thanh công cụ dạng khay ô vuông**, và **hiệu ứng lội nước** (ngập ~38% thân dưới + 2 vòng gợn sóng).
  - **Cây hữu cơ phi-lưới & che khuất Y-sort thật** ([sprites.js](file:///f:/WB/src/render/sprites.js), [renderer.js](file:///f:/WB/src/render/renderer.js)): 5 mẫu cây pixel-art `32×36` (sồi xanh, cây ô-liu vàng, rừng ngọc, thông, cây non), chỉ mọc ~46% số ô rừng **và thưa ~8.5% trên đồng cỏ** kèm lệch vị trí dưới mức ô; ở zoom `>= 0.65`, cây được gộp Y-sort chung với thực thể & công trình (đi trước che cây, đi sau bị tán cây che).

- **Chặng 10 — Lịch 365 ngày, khai thác biến mất cây/quặng, kỹ năng vô hạn & công trình/thuyền mới**
  - **Lịch 365 ngày/năm** ([climate.js](file:///f:/WB/src/sim/climate.js), [simulation.js](file:///f:/WB/src/sim/simulation.js)): giữ nguyên nhịp `1 năm = 120s` ở `1x`, chia mùa đều (`Xuân` 1–91, `Hạ` 92–182, `Thu` 183–273, `Đông` 274–365).
  - **Cây hữu hạn & mỏ quặng nhỏ** ([worldMap.js](file:///f:/WB/src/world/worldMap.js), [minerals.js](file:///f:/WB/src/world/minerals.js), [saveLoad.js](file:///f:/WB/src/storage/saveLoad.js)): thêm `treeType`/`treeWood` lưu trữ được, chặt hết cây tự biến mất (có mầm non tái sinh chậm trong rừng), giảm trữ lượng từng mỏ quặng để khai thác cạn biến mất thật; thêm **animation vung rìu + dăm gỗ** và **vung cuốc chim + tia lửa đá** khi khai thác.
  - **Kỹ năng không giới hạn cấp & cân bằng XP qua nhiều đời** ([traits.js](file:///f:/WB/src/sim/traits.js), [behavior.js](file:///f:/WB/src/sim/behavior.js), [civilization.js](file:///f:/WB/src/sim/civilization.js)): bỏ trần `Lv.10`, siết đường cong giảm dần **`1 + lv*0.9 + lv²*0.45`**, giảm ~4–5× XP mỗi hành động/giây cho cả 9 kỹ năng, tăng di truyền thiên hướng nghề (`1.35×`) và dòng họ danh nhân (`1.20×`) để đời sau thực sự vượt đời trước.
  - **Công trình mới, phân tầng mở khóa chặt chẽ & mở rộng theo dân số** ([civilization.js](file:///f:/WB/src/sim/civilization.js), [species.js](file:///f:/WB/src/sim/species.js), [renderer.js](file:///f:/WB/src/render/renderer.js), [civPanel.js](file:///f:/WB/src/ui/civPanel.js)): mới lập **`Trại`** **chỉ có Lửa trại (`hall lv.1`) & Lều (`house lv.1`)**; lên **`Làng`** (`pop >= 10, nhà >= 2`) mới mở `Hội quán gỗ`, `Nhà gỗ`, `Nông trại`, `Xưởng`, `Kho lương`, `Cầu`, `Bến cảng`, `Nhà sàn`, `Lửa trại`, `Trạm y tế`; lên **`Thị trấn`/`Thành bang`** (`pop >= 18/28`) mới mở `Chợ`, `Cối xay gió` (`+25%` nông nghiệp), `Tháp canh`, `Kỳ quan` và nhà/tòa thành đá `lv.3`. Tự động mở rộng **lãnh thổ (`R9 → R26`)**, trần công trình & `softCap` người (`180`) theo dân số; kèm **Thuyền buôn lớn** và **Chiến thuyền**.

- **Chặng 11 — Làm chậm nhịp độ toàn thế giới & sprite công trình pixel-art đồng bộ**
  - **Làm chậm tiến độ phát triển** ([species.js](file:///f:/WB/src/sim/species.js), [civilization.js](file:///f:/WB/src/sim/civilization.js), [behavior.js](file:///f:/WB/src/sim/behavior.js)): tăng `reproCooldown` người (`75 → 130`), nâng mạnh `BUILDING_WORK` (`campfire 55`, `house lv.1 85`, `lv.2 135`, `lv.3 210`, `wonder 520`), thêm `civ.buildCooldown = 24s` giữa mỗi lần khởi công/nâng cấp, giới hạn `maxOpenSites = 1` ở `Trại`/`Làng` (`2` ở `Thị trấn`/`Thành bang`), giãn ngoại giao (`6s → 12s`), chu kỳ làm việc (`1.8s → 2.6s`) & nhịp búa xây (`1.2s → 1.5s`).
  - **Khóa cấp khu định cư theo tuổi đời (`civAgeYears`)**: `Trại` → `Làng` (`pop >= 11, nhà >= 3, >= 2 năm`) → `Thị trấn` (`pop >= 18, nhà >= 5, >= 4.5 năm`) → `Thành bang` (`pop >= 28, nhà >= 8, >= 8 năm`).
  - **Sprite công trình pixel-art thuần lưới** ([buildingSprites.js](file:///f:/WB/src/render/buildingSprites.js), [renderer.js](file:///f:/WB/src/render/renderer.js)): thay toàn bộ hàm vẽ vector `lineTo`/`ellipse` bằng cache sprite pixel-art có mái ngói bậc thang, viền tối 1px, vẽ `imageSmoothingEnabled = false`; rút gọn ~536 dòng trong `renderer.js` và chỉ giữ overlay động nhẹ (lửa trại, cánh cối xay gió, gợn sóng nhà sàn, hào quang kỳ quan, giàn giáo xây dựng).
  - **Mở rộng dạng nhà & công trình mới**: 3 mẫu **Lều** (`house lv.1`), 3 mẫu **Nhà gỗ** (`house lv.2`), 2 mẫu **Nhà đá gỗ** (`house lv.3`), thêm **Giếng nước làng (`well`)** giảm 25% nguy cơ dịch bệnh và **Quán trọ (`tavern`)** tăng `+25%` hồi năng lượng khi nghỉ & `+2` điểm giao thương ngoại giao.

- **Chặng 12 — Núi đá xám liền khối, giao thương đường biển & chiến tranh chinh phục lãnh thổ**
  - **Núi đá xám nối liền theo lân cận 8 hướng** ([sprites.js](file:///f:/WB/src/render/sprites.js)): bỏ hẳn hình chóp tam giác nhọn trên từng ô; vẽ khối đá pixel xám chuyển tầng (sườn ngoài xám đậm, sống núi cao xám sáng, lõi dãy núi lớn phủ tuyết lấm tấm), vách đá dựng đứng phía Nam, viền sáng Bắc/Tây, bóng đổ và đá vụn dưới chân núi.
  - **Giao thương đường biển rõ nét** ([civilization.js](file:///f:/WB/src/sim/civilization.js), [behavior.js](file:///f:/WB/src/sim/behavior.js), [renderer.js](file:///f:/WB/src/render/renderer.js)): ưu tiên xây Bến cảng sớm hơn ở cấp `Làng`, tự động cắt cử thương nhân khi có bến, thêm `_findCoastalWaterNear`, `_lineCrossesWater`, hải trình `seaRoute` + điểm giữa ngoài khơi `seaWaypoint` (`timer = 48s`) để tàu buôn thực sự ra biển; hiện đường biển xanh–vàng từ `zoom >= 0.45` và ký hiệu `$` trên tàu buôn từ `zoom >= 0.55`.
  - **Chiến tranh đẫm máu, xóa sổ & chiếm đóng lãnh thổ** ([civilization.js](file:///f:/WB/src/sim/civilization.js), [behavior.js](file:///f:/WB/src/sim/behavior.js), [renderer.js](file:///f:/WB/src/render/renderer.js), [civPanel.js](file:///f:/WB/src/ui/civPanel.js)): lính tiến sâu vào lõi làng địch (`t = 0.95`), dân làng trưởng thành tự vệ khi bị đánh, tăng sát thương chiến tranh (`1.25×`, `attackCooldown = 0.7s`) kèm chớp lửa va chạm. Khi đàm phán hòa bình thất bại hoặc một bên sụp đổ (`<= 2` người còn sống hoặc bị tiêu diệt hoàn toàn trong `_syncMembers`), gọi `conquerCivilization`: xóa sổ làng thua, chuyển toàn bộ công trình + 60% tài nguyên + vùng chiếm đóng (`annexedZones`) sang làng thắng (lưu/tải tự động). Đồng thời gộp gọn 2 bản sao `_drawVillagePaths` bị lặp trong `renderer.js`.

- **Chặng 13 — Lãnh thổ ô vuông độc quyền kiểu WorldBox (không giao nhau)**
  - **Lưới lãnh thổ `TERRITORY_ZONE_SIZE = 4`** ([civilization.js](file:///f:/WB/src/sim/civilization.js)): mỗi ô vuông `4×4` gạch (`64×64px`) chỉ thuộc duy nhất **1 nền văn minh** (ưu tiên ô chứa công trình, sau đó khoảng cách/độ mạnh gần nhất; bỏ qua ô thuần `DEEP_WATER` để ranh giới ôm sát bờ đảo/lục địa). Dùng cache `Uint16Array` kèm `invalidateTerritory()`, chặn xây nhà lấn sang đất địch và ưu tiên kết nạp dân tự do theo ô lãnh thổ.
  - **Vẽ ranh giới bậc thang kiểu WorldBox** ([renderer.js](file:///f:/WB/src/render/renderer.js)): xóa toàn bộ viền tròn `ctx.arc(...)`; tô màu mảng vuông kèm đường lưới mảnh và chỉ vẽ viền ngoài bậc thang (có viền tối tương phản) tại các cạnh tiếp giáp đất trống hoặc lãnh thổ khác.
  - **Giao diện bảng Văn minh** ([civPanel.js](file:///f:/WB/src/ui/civPanel.js)): đổi hiển thị `Lãnh thổ: R...` thành **`Lãnh thổ: N ô`**.

- **Chặng 14 — Nhãn đường ngoại giao & đồng phục nghề theo màu làng**
  - **Giải thích & gắn nhãn đường nối ngoại giao** ([renderer.js](file:///f:/WB/src/render/renderer.js)): ở lớp `Lãnh thổ`, ẩn đường nối `Hòa bình` thường cho thoáng và gắn nhãn giữa đường (`Thân thiện`, `Thương mại`, `Hợp tác`, `Căng thẳng`, `Đối đầu`, `Xung đột`) đồng màu với đường kẻ.
  - **Đồng phục nghề riêng theo màu làng** ([sprites.js](file:///f:/WB/src/render/sprites.js), [renderer.js](file:///f:/WB/src/render/renderer.js)): thêm `getHumanSprite(variant, job, civColor, frameIdx)` có cache với **10 kiểu trang phục khác nhau** (`farmer` yếm, `hunter` áo choàng có mũ, `forager` ghi-lê, `fisher` áo sọc thủy thủ, `guard` giáp ngực + áo choàng, `miner` đồ bảo hộ than, `builder` dây da chéo, `crafter` tạp dề da thợ rèn, `merchant` áo dài viền vàng, `healer` áo choàng trắng), tất cả phối theo **màu của làng** (kèm sọc màu trên khiên bảo vệ và băng nón nông dân/ngư dân).

- **Chặng 15 — Mở rộng bản đồ `192×192`, lãnh thổ gọn theo dân số & làm chậm sâu hơn**
  - **Bản đồ `192×192` (`2.25×` diện tích)** ([main.js](file:///f:/WB/src/main.js), [worldMap.js](file:///f:/WB/src/world/worldMap.js), [camera.js](file:///f:/WB/src/render/camera.js), [simulation.js](file:///f:/WB/src/sim/simulation.js)): chỉnh tỉ lệ nhiễu tạo lục địa/vịnh/dãy núi rộng hơn, hạ `minZoom: 0.18`, rải 4 bộ lạc nhỏ khởi đầu (`8` người/bộ lạc) và tăng mật độ động vật `1.35×`.
  - **Lãnh thổ bám sát dân số (vừa nở vừa co)** ([civilization.js](file:///f:/WB/src/sim/civilization.js), [behavior.js](file:///f:/WB/src/sim/behavior.js)): bỏ `+1.5` độ dư ở `getTerritoryGrid`, khởi tạo `Trại` ở `radius: 5` (`5–6` ô vuông thay vì `29–37` ô), đổi công thức `4 + Math.floor(pop / 5) + Math.floor(completedHouses * 0.45)`.
  - **Nhịp phát triển chậm hơn sâu** ([simulation.js](file:///f:/WB/src/sim/simulation.js), [species.js](file:///f:/WB/src/sim/species.js), [civilization.js](file:///f:/WB/src/sim/civilization.js), [behavior.js](file:///f:/WB/src/sim/behavior.js)): `1 năm = 180s` (`1x`), `reproCooldown: 210`, `reproMinAge: 20`, `adultAge: 16`, tăng `BUILDING_WORK` (`house lv.1: 135`, `lv.2: 220`, `lv.3: 340`, `wonder: 820`), `buildCooldown: 45s`, nhịp lao động `3.4s`, nhịp búa xây `2.2s`, ngoại giao `18s`, ngưỡng tuổi đời (`Làng >= 4 năm`, `Thị trấn >= 9 năm`, `Thành bang >= 16 năm`).

---

Toàn bộ 15 chặng đã hoàn thành và kiểm chứng tự động qua `?test=1` (21/21 nhóm kiểm thử `PASS`, `1.000` thực thể `2.115 ms/tick`, cân bằng `1.200` ticks `0.232 ms/tick`, `11/11` loài sống, không lỗi console) cùng kiểm thử trực quan trên trình duyệt.
