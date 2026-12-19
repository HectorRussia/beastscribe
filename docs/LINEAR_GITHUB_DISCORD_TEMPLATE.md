# คู่มือต่อยอด Linear → GitHub → Discord สำหรับโปรเจกต์ใหม่

เอกสารนี้ใช้ส่งต่อให้ LLM หรือผู้พัฒนาเพื่อติดตั้ง automation ใน repository ใหม่ โดยอ้างอิงระบบที่ทดสอบจริงแล้วใน Book_fantasy สามารถคัดลอก Markdown ไฟล์นี้ไปเริ่มคุยในโปรเจกต์ใหม่ได้

**ไฟล์นี้เป็นคู่มือและข้อกำหนด ไม่ใช่ workflow ที่รันได้ด้วยตัวเอง** ต้องนำ workflow, สคริปต์ และ tests ไปปรับด้วย หากไม่มีไฟล์ต้นแบบ ให้ LLM อ่านจากแหล่งที่ระบุหรือสร้าง implementation ตามข้อกำหนดนี้ แล้วทดสอบใหม่

## 1. Flow ที่ต้องการ

```mermaid
flowchart LR
    A[ลากงานเข้า In Progress] --> B[สร้าง feature branch จาก Linear]
    B --> C[เปิด PR พร้อมตรวจเข้า dev]
    C --> D[In Review]
    D --> E[Merge feature เข้า dev]
    E --> F[QA]
    F --> G[Merge dev เข้า main ด้วย merge commit]
    G --> H[Prod]
    H --> I[แจ้ง Discord]
```

| เหตุการณ์ | เงื่อนไขสถานะ | ผล |
| --- | --- | --- |
| สร้าง branch, copy branch name หรือ push โดยยังไม่มี PR | ทุกสถานะ | ไม่เปลี่ยน |
| เปิด Draft PR | ทุกสถานะ | ไม่เปลี่ยน |
| เปิด/เปิดใหม่ PR พร้อมตรวจเข้า dev หรือกด Ready for review | In Progress | In Review |
| Push เพิ่มหรือแก้ไข PR พร้อมตรวจที่เข้า dev | In Progress | In Review |
| Merge feature เข้า dev | In Progress หรือ In Review | QA |
| Merge dev เข้า main | QA | Prod แล้วแจ้ง Discord |
| Merge dev เข้า main | Prod อยู่แล้ว | ไม่เขียนซ้ำ; ระบุว่าอยู่ Prod แล้วใน Discord |
| Merge dev เข้า main | สถานะอื่น | คงเดิม; ระบุว่าไม่ได้ย้ายใน Discord |
| ปิด PR โดยไม่ merge | ทุกสถานะ | ไม่เปลี่ยนและไม่แจ้ง Discord |
| Merge feature เข้า main โดยตรง | ทุกสถานะ | แจ้ง Discord เท่านั้น ไม่ย้ายเป็น Prod |

ผู้ใช้ควบคุม `your_task`, `In Progress`, `reject` และการตรวจรับงานด้วยมือ ไม่มี automation ย้ายไป Done การย้ายสถานะใน Linear อย่างเดียวไม่เรียก GitHub Actions

**Prod หมายถึงงาน merge เข้า production branch แล้ว ไม่ใช่หลักฐานว่า deploy สำเร็จ** หากโปรเจกต์ใหม่ต้องรอ deployment จริง ต้องเปลี่ยน trigger และเกณฑ์สำเร็จให้สัมพันธ์กับ deployment pipeline

## 2. กรอกข้อมูลโปรเจกต์ใหม่ก่อนเริ่ม

ค่าระหว่าง `<...>` คือช่องให้กรอก ไม่ใช่ค่าที่นำไปรันได้ อย่าใส่ API key หรือ webhook URL จริงในเอกสารนี้

| รายการ | ค่าของโปรเจกต์ใหม่ | ตัวอย่างจากต้นแบบ (ห้ามใช้ต่อโดยไม่ตรวจ) |
| --- | --- | --- |
| GitHub repository | `<OWNER/REPOSITORY>` | HectorRussia/beastscribe |
| Linear workspace URL key | `<WORKSPACE_KEY>` | foro |
| ชื่อทีม Linear | `<TEAM_NAME>` | Book_fantasy |
| รหัสทีม Linear | `<TEAM_KEY>` | BOO |
| Development branch | `<DEV_BRANCH>` | dev |
| Production branch | `<PROD_BRANCH>` | main |
| สถานะเริ่มทำ | `<IN_PROGRESS_STATE>` | In Progress |
| สถานะรอตรวจ | `<IN_REVIEW_STATE>` | In Review |
| สถานะทดสอบ | `<QA_STATE>` | QA |
| สถานะขึ้น production branch | `<PROD_STATE>` | Prod |
| ชื่อ repository secret สำหรับ Linear | `<LINEAR_SECRET_NAME>` | LINEAR_HORN_PROD_BOOK |
| ชื่อ repository secret สำหรับ Discord | `<DISCORD_SECRET_NAME>` | DISCORD_WEBHOOK_URL |
| ชนิดปลายทาง Discord | `<forum-thread หรือ text-channel>` | forum-thread |
| ชื่อช่องและโพสต์ Discord | `<CHANNEL / POST_NAME>` | book-fantasy-world / ส่งงาน Done |
| Discord thread ID (กรณี forum) | `<THREAD_ID>` | ใช้ของโปรเจกต์ใหม่ |
| ชื่อผู้ส่งข้อความ | `<BOT_DISPLAY_NAME>` | Deployment Bot |
| เขตเวลาที่แสดง | `<TIMEZONE>` | Asia/Bangkok |

ชื่อทีมกับรหัสทีมไม่ใช่สิ่งเดียวกัน เช่นชื่อ Book_fantasy ใช้รหัส BOO ส่วน workspace foro มีหลายทีมได้ ต้องตรวจรหัสจาก Team settings หรือ URL ของทีม ไม่อนุมานจากชื่อ

## 3. ไฟล์ต้นแบบที่ต้องนำไปด้วย

ต้นแบบที่ใช้ทดสอบ BOO-4 สำเร็จอยู่ที่ [Book_fantasy source snapshot](https://github.com/HectorRussia/beastscribe/tree/f6dcfb2153e828a9b50307b1262b01a2f7a2cd93) โดย snapshot นี้ตรึงเวอร์ชัน ไม่เปลี่ยนตามงานใหม่บน main

```text
.github/
  workflows/
    linear-status-sync.yml
    discord-main-merge.yml
  scripts/
    linear-status-sync.mjs
    linear-status-sync.test.mjs
    discord-main-merge.mjs
    discord-main-merge.test.mjs
  LINEAR.md
```

สคริปต์ Discord import ตัวช่วยจากสคริปต์ Linear จึงต้องนำไปทั้งคู่ อย่าคัดลอกเฉพาะ YAML หรือเฉพาะคู่มือ ตรวจเงื่อนไขการนำโค้ดต้นแบบไปใช้ให้เหมาะกับบริบทของโปรเจกต์ปลายทางด้วย

หากต้นแบบเปิดไม่ได้ ให้แจ้งข้อจำกัดตามจริงและขอไฟล์ที่ขาด หรือสร้างจากข้อกำหนดในเอกสารนี้โดยระบุว่าเป็น implementation ใหม่

## 4. จุดที่ LLM ต้องปรับให้ครบ

ต้นแบบยังมีค่าประจำโปรเจกต์ฝังอยู่หลายจุด **การเปลี่ยนเฉพาะ TEAM หรือชื่อ secret จุดเดียวไม่พอ**

| ส่วน | สิ่งที่ต้องตรวจและปรับ |
| --- | --- |
| Linear workflow | base branch, เงื่อนไขชื่อ branch `contains(..., 'boo-')`, checkout branch ที่เชื่อถือได้, secret mapping |
| Linear script | TEAM, WORKSPACE, TARGET_BRANCH, regex แยกรหัส issue, ชื่อสถานะต้นทาง/ปลายทาง, ข้อความ error |
| Discord workflow | production branch, checkout production branch, secret mapping |
| Discord script | workspace/team ใน GraphQL และ validation, เงื่อนไข dev/main, query รายการ PR, URL ของ issue, QA/Prod, ข้อความและชื่อ bot, timezone |
| Discord destination | thread_id และการตรวจ channel_id ที่ Discord ตอบกลับ; ต้นแบบบังคับใช้ forum thread |
| Tests | fixture, รหัส issue, repository, team/workspace, ชื่อสถานะ, URL, bot name และ expected output |
| เอกสาร | ตาราง flow, ขั้นตอนติดตั้ง, ตัวอย่างชื่อ branch, ชื่อ secrets และคำสั่งทดสอบ |

ใช้รหัสจาก **ชื่อ branch ที่ Copy git branch name จาก Linear** เท่านั้น เช่น `user/app-123-feature` ไม่ดึงรหัสจาก PR title, description หรือ commit message รองรับตัวพิมพ์เล็ก–ใหญ่และตรวจขอบเขตรหัสให้ครบ ห้ามให้ `XAPP-123` หรือ `APP-123abc` ถูกมองเป็น `APP-123`

หากทำ regex จากค่าตั้งค่า ต้อง escape อักขระพิเศษก่อนใช้ หากเปลี่ยนไปใช้ไฟล์ config ร่วม ต้องตรวจว่า workflow checkout ไฟล์นั้นมาด้วย เพราะต้นแบบใช้ sparse checkout เฉพาะ scripts

ชื่อ GitHub Secret กับ environment variable ภายในสคริปต์สามารถต่างกันได้ เช่น:

```yaml
env:
  LINEAR_API_KEY: ${{ secrets.LINEAR_API_KEY }}
  DISCORD_WEBHOOK_URL: ${{ secrets.DISCORD_WEBHOOK_URL }}
```

ตัวอย่างด้านบนสมมติว่าโปรเจกต์ใหม่ตั้ง repository secret ชื่อ LINEAR_API_KEY ถ้าเลือกชื่ออื่น ให้แก้ด้าน `secrets.<ชื่อ>` ทั้งสอง workflow ให้ตรงกัน ไม่จำเป็นต้องเปลี่ยนตัวแปรภายในสคริปต์

## 5. เตรียม Linear และ Discord

### Linear

1. ตรวจว่าทีมเป้าหมายมีสถานะทั้ง In Progress, In Review, QA, Prod หรือชื่อที่ตกลงใหม่ สะกดและเว้นวรรคตรงกัน
2. สร้าง personal API key ใหม่ ให้สิทธิ์ Read และ Write และจำกัดเฉพาะทีมของโปรเจกต์ใหม่
3. เก็บค่าใน repository Actions secret ตาม `<LINEAR_SECRET_NAME>` ไม่เติม Bearer สำหรับ personal API key
4. ตรวจ automation เดิมของ Linear GitHub integration ให้ไม่แย่งเปลี่ยนสถานะกับ Actions โดยพิจารณาผลต่อ repo อื่นหากใช้ทีมร่วมกัน
5. หากต้องการลาก In Progress เอง ให้ปิดการเปลี่ยนสถานะเมื่อคัดลอกชื่อ branch

ไม่จำเป็นต้องติดตั้ง Linear GitHub integration เพื่อให้ API workflow นี้ทำงาน หากต้องการ PR attachment ใน Linear ให้ตั้ง integration เพิ่มแยกต่างหาก

### Discord

1. ผู้มีสิทธิ์ Manage Webhooks สร้าง webhook ในช่องปลายทางของโปรเจกต์ใหม่
2. สำหรับ forum ให้สร้าง/เลือกโพสต์ปลายทาง เปิด Developer Mode แล้วคัดลอก ID ของโพสต์นั้น
3. เก็บ URL ใน repository Actions secret ตาม `<DISCORD_SECRET_NAME>` โดยใช้รูปแบบ:

```text
https://discord.com/api/webhooks/<WEBHOOK_ID>/<WEBHOOK_TOKEN>?thread_id=<THREAD_ID>
```

4. เก็บ URL เต็มไว้ใน Secret เท่านั้น ไม่วางในแชต โค้ด README หรือ screenshot
5. ชื่อในโค้ด `username` จะแทนชื่อที่ตั้งในหน้า webhook; เปลี่ยนให้ตรงทั้งสคริปต์และ test
6. รูปโปรไฟล์เปลี่ยนที่หน้า webhook ได้ ต้นแบบไม่ได้ส่ง avatar_url ทับ

**ถ้าจะใช้ text channel:** ต้องปรับสคริปต์และ tests ให้ยอมรับการไม่มี thread_id และตรวจปลายทางด้วย channel ID ที่กำหนดแทน การลบ query string อย่างเดียวใช้กับต้นแบบปัจจุบันไม่ได้ อย่าใส่ ID ช่องข้อความลง thread_id เพื่อหลบ validation

## 6. ติดตั้งทีละขั้น: dev ก่อน main

1. ตรวจ repo, คำสั่งจาก AGENTS.md, workflow เดิม, สิทธิ์, branch protections และ default branch ก่อนแก้ไข
2. สร้าง development branch หากยังไม่มี และสร้าง branch ติดตั้งจาก development branch ห้ามทับงานเดิม
3. ปรับไฟล์ทั้งหมด รัน tests/lint แล้วเปิด PR ติดตั้งเข้า development branch
4. Merge PR ติดตั้งเข้า development branch ก่อน PR นี้ไม่จำเป็นต้องมีรหัส issue และอาจถูก skip โดย Linear job
5. สร้างงานทดสอบใน Linear และสร้าง feature branch จาก development branch ที่ติดตั้งแล้ว
6. ทดสอบ feature → dev ให้ผ่าน In Review และ QA แล้วจึงทำ release dev → main เมื่ออยู่ในขอบเขตที่ผู้ใช้อนุญาต
7. ใช้ **Create a merge commit** สำหรับ dev → main เพื่อเก็บ ancestry ที่ใช้แยกรอบ release

Linear workflow ใช้ `pull_request` และโหลด scripts ที่ตรวจแล้วจาก development branch จึงเริ่มทดสอบฝั่ง dev ได้ก่อน main ส่วน Discord โหลด scripts จาก production branch หลัง merge ห้ามย้อนลำดับไปติดตั้งเข้า main ก่อนโดยไม่จำเป็น

PR จาก fork ถูกข้าม รองรับ branch ภายใน repository เดียวกัน หาก PR มี merge conflict ให้แก้ก่อน เพราะ pull_request workflow อาจไม่ทำงาน

หากโปรเจกต์ปลายทางมี branch/release strategy ต่างจากนี้ เช่นใช้ release branches หรือบังคับ squash ทุกครั้ง ให้ตกลงวิธีใหม่ก่อน ไม่ถือว่าต้นแบบรองรับโดยอัตโนมัติ

## 7. การรวบรวมงานและการแจ้งผล

- dev → main: อ่านสอง parent ของ merge commit แล้ว compare SHA ของ main ก่อน merge กับ SHA ของ dev ในรอบนั้น ไม่ใช้ตำแหน่ง branch ล่าสุด
- อ่าน commit และ PR ที่ merge เข้า dev แบบ pagination จับคู่ merge_commit_sha แล้วดึงรหัส issue จากชื่อ branch ของ PR ย่อย
- รวมรหัสซ้ำเป็นงานเดียว และอ่านชื่อ ผู้รับผิดชอบ สถานะ และ URL จาก Linear เฉพาะ workspace/team ที่กำหนด
- ตรวจสถานะ Prod และข้อมูลทุกงานก่อนเขียน แล้วอ่านสถานะล่าสุดอีกครั้งก่อนแต่ละ update
- เปลี่ยนเฉพาะ QA → Prod; งานที่อยู่ Prod แล้วไม่เขียนซ้ำ สถานะอื่นคงเดิม
- ส่ง embed สีเขียวหลังอัปเดตสำเร็จทั้งหมด แสดงจำนวนที่เปลี่ยน รายการงาน ลิงก์ ผู้รับผิดชอบ PR ผู้ merge และเวลา
- งานไม่มีผู้รับผิดชอบแสดง “ยังไม่ระบุ”; ระวังว่าชื่อที่ส่งออกอาจเป็นอีเมลตามค่าของ Linear จึงเลือกช่อง Discord ที่ผู้รับเหมาะสมกับข้อมูล
- ปิด mentions, escape ข้อความจากผู้ใช้ และแบ่งรายการให้ไม่เกินขีดจำกัดของ Discord
- ใช้ wait=true และตรวจ message ID กับ destination ID ที่ Discord ตอบกลับ ไม่ตีความ HTTP success อย่างเดียวเป็นผลทดสอบครบ flow

## 8. ความปลอดภัยและข้อจำกัดที่ต้องรักษา

- ใช้ GitHub token เฉพาะ contents: read และ pull-requests: read; ไม่เปิดสิทธิ์ write ทั้ง repo เพื่อแก้ปัญหาโดยไม่ตรวจสาเหตุ
- ไม่ checkout/run โค้ด feature PR ใน job ที่ใช้ secret; ต้นแบบอ่าน scripts จาก branch ปลายทางที่เชื่อถือได้ แต่ผู้มีสิทธิ์เขียน repo ยังสามารถแก้ workflow ได้ จึงต้องจำกัดสิทธิ์ผู้ร่วมงานด้วย
- ปักหมุด third-party Actions ด้วย commit SHA และตรวจเวอร์ชัน/ข้อกำหนด runtime เมื่อนำไปใช้ใหม่
- ไม่พิมพ์ token, webhook URL, headers หรือ response/error body ดิบลง logs
- เมื่อ API ล้มเหลว ให้ job fail ชัดเจน ไม่รายงานสำเร็จและไม่ส่งข้อความสำเร็จปลอม
- ตั้งกฎป้องกัน main/dev ตามบริบท: ผ่าน PR, ป้องกัน force push/ลบ branch และตรวจขอบเขต admin bypass
- ไม่เปิด Require linear history หากยังใช้ merge commit สำหรับ release; ไม่ตั้ง Discord job หลัง merge เป็น required check ก่อน merge
- Tests ในต้นแบบรันผ่าน Node CLI ไม่ได้มี pre-merge test workflow แยกมาให้ หากต้องการ required checks ต้องเพิ่ม CI ทดสอบจริงก่อนกำหนดกฎ

ข้อจำกัดเดิม:

1. หนึ่งงานต่อหนึ่ง branch/PR; หลาย PR ของงานเดียวกันไม่ได้รอทุก PR merge ครบก่อนเข้า QA
2. API ไม่มี atomic conditional update: อ่านแล้วอัปเดตอาจชนกับการลากด้วยมือในช่วงสั้น ๆ
3. Partial failure อาจทำให้บางงานเข้า Prod แล้ว หาก rerun ให้ข้ามงานที่อยู่ Prod และทำงานที่เหลือ
4. ถ้า Discord ล้มเหลวหลังเปลี่ยน Prod ไม่ย้อนสถานะกลับ QA
5. ยังไม่มีฐานข้อมูลกันการส่ง Discord ซ้ำ; rerun หรือ timeout หลัง Discord รับข้อความไปแล้วอาจส่งซ้ำ
6. ไม่มีการตรวจคุณภาพโค้ดหรือ deployment จากชื่อสถานะ QA/Prod การ merge คือ trigger ตามที่ตกลงเท่านั้น

## 9. ตรวจรับก่อนใช้งานจริง

รันจาก root ของ repo ด้วย Node.js 24 สำหรับต้นแบบนี้:

```sh
node --check .github/scripts/linear-status-sync.mjs
node --check .github/scripts/discord-main-merge.mjs
node --test .github/scripts/linear-status-sync.test.mjs .github/scripts/discord-main-merge.test.mjs
```

ตรวจ YAML ด้วย actionlint หากติดตั้งไว้:

```sh
actionlint -shellcheck= .github/workflows/linear-status-sync.yml .github/workflows/discord-main-merge.yml
```

| ทดสอบ | ผลที่ต้องได้ |
| --- | --- |
| รหัสทีมใหม่, ตัวพิมพ์เล็ก/ใหญ่, รหัสไม่สมบูรณ์, หลายรหัส | จับคู่ถูกหรือข้าม/หยุดอย่างชัดเจน ไม่เดางาน |
| Draft → Ready, reopen, push เพิ่ม | เปลี่ยน In Progress → In Review เฉพาะ PR ที่พร้อมตรวจ |
| reject → push เพิ่ม | คง reject จนผู้ใช้ลากกลับ In Progress |
| Merge feature → dev | QA; ไม่มี Discord notification |
| ปิด PR ไม่ merge, fork, branch อื่น | ไม่มีการเปลี่ยนสถานะผิด flow |
| Merge dev → main | เฉพาะ QA → Prod และแจ้งปลายทางที่กำหนด |
| งานอยู่ Prod, Done หรือ Canceled | ไม่เขียนทับ |
| หลายหน้า API และงานซ้ำ | ครบทุกงานในรอบ release ไม่ปนงานเก่าหรือใหม่กว่า snapshot |
| secret ขาด, ทีม/workspace ผิด, ไม่พบ Prod | fail โดยไม่แตะข้อมูลผิดทีม |
| Linear/Discord failure และ rerun | ไม่อ้างผลสำเร็จเกินจริงและไม่ย้อนสถานะ |

ทดสอบจริงด้วย issue ใหม่ของทีมปลายทาง: In Progress → เปิด PR เข้า dev → In Review → merge dev → QA → merge dev เข้า main → Prod → ตรวจข้อความ Discord ในโพสต์ที่ถูกต้อง เก็บลิงก์ PR, Actions run และ message/thread IDs ที่ยืนยัน ห้ามอ้างว่าติดตั้งสำเร็จเพียงเพราะ tests แบบ mock ผ่าน

## 10. Prompt พร้อมใช้กับ LLM

คัดลอกข้อความนี้พร้อมกรอกตารางในหัวข้อ 2 แล้วแนบเอกสารนี้ หาก LLM เข้าถึงต้นแบบไม่ได้ ให้แนบไฟล์ในหัวข้อ 3 ด้วย

```text
ช่วยติดตั้งระบบ Linear → GitHub → Discord ในโปรเจกต์นี้ โดยใช้
LINEAR_GITHUB_DISCORD_TEMPLATE.md และไฟล์ต้นแบบที่แนบ/อ้างอิงเป็นแนวทาง

อ่าน repository และคำสั่งของโปรเจกต์ก่อน แล้วปรับให้ตรงกับข้อมูลใหม่:
- Repository: <OWNER/REPOSITORY>
- Linear workspace: <WORKSPACE_KEY>
- Linear team name / key: <TEAM_NAME> / <TEAM_KEY>
- Development / production branch: <DEV_BRANCH> / <PROD_BRANCH>
- สถานะ: <IN_PROGRESS_STATE> → <IN_REVIEW_STATE> → <QA_STATE> → <PROD_STATE>
- Repository secret names: <LINEAR_SECRET_NAME>, <DISCORD_SECRET_NAME>
- Discord destination: <forum-thread หรือ text-channel>, <CHANNEL / POST_NAME>
- Discord destination ID: <THREAD_ID หรือ CHANNEL_ID ตามชนิดปลายทาง>
- Bot display name / timezone: <BOT_DISPLAY_NAME> / <TIMEZONE>

Flow:
เปิด PR พร้อมตรวจ feature → dev: In Progress → In Review
Merge feature → dev: In Progress หรือ In Review → QA
Merge dev → main ด้วย merge commit: เฉพาะ QA → Prod แล้วแจ้ง Discord
คงสถานะอื่น เช่น your_task, reject, Done และ Canceled และไม่เขียน Prod ซ้ำ
Draft ไม่เปลี่ยนสถานะ ส่วน feature → main โดยตรงแจ้งอย่างเดียว

ใช้ข้อมูลในตารางเป็นค่าของโปรเจกต์นี้ อย่าคง BOO, foro, ชื่อ repo,
secret names หรือปลายทาง Discord ของต้นแบบโดยไม่ได้ตรวจ
ตรวจทั้ง YAML, regex, GraphQL, validation, checkout refs, imports,
tests, URLs และเอกสาร ไม่แก้เพียงชื่อทีมจุดเดียว

ถ้าข้อมูลที่จำเป็นหาไม่ได้ ให้ถามเฉพาะข้อมูลที่ขาด ห้ามเดาทีมหรือช่องปลายทาง
ห้ามขอให้ส่งค่าลับลงแชต ให้ผู้ใช้เก็บใน GitHub Actions secrets
ถ้าชนกับ workflow เดิมให้เสนอการปรับที่รักษาพฤติกรรมเดิมก่อน

ทำให้โค้ดและ tests พร้อมตรวจ แล้วติดตั้งตามลำดับ dev ก่อน main
ดำเนินการ push/merge/ส่งข้อความจริงตามขอบเขตที่ฉันอนุญาตในแชตนี้
หากยังไม่ได้อนุญาตขั้นใด ให้รายงานขั้นถัดไปพร้อมผลที่ตรวจได้แล้ว
รายงานแยกชัดเจนว่าอะไรทดสอบแบบ mock และอะไรผ่านกับบริการจริง
```

## แหล่งอ้างอิง

- [Linear GraphQL API](https://linear.app/developers/graphql)
- [Linear API keys และขอบเขตทีม](https://linear.app/docs/api-and-webhooks)
- [Linear GitHub integration](https://linear.app/docs/github)
- [GitHub Actions events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)
- [GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
- [Discord Webhook API](https://docs.discord.com/developers/resources/webhook#execute-webhook)

เอกสารนี้อิงต้นแบบ Book_fantasy ณ วันที่ 1 ตุลาคม 2026 เมื่อนำไปใช้ใหม่ ให้ตรวจเอกสารบริการและเวอร์ชัน Actions อีกครั้ง การที่ต้นแบบเคยผ่านกับ BOO-4 ไม่รับประกันสิทธิ์หรือการตั้งค่าของโปรเจกต์ใหม่
