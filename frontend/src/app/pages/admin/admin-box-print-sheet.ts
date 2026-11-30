import { ChangeDetectionStrategy, Component, computed, inject, input, ViewEncapsulation } from '@angular/core';
import type { AdminBoxDetail } from '../../core/admin-api';
import { I18n, type Tr } from '../../core/i18n';
import { QrImage } from '../../shared/qr-image';

type Qr = AdminBoxDetail['qr'][number];

const CARD: Record<'1' | '2', { title: Tr; hint: Tr }> = {
  '1': { title: { th: 'QR หน้าตู้', en: 'Front QR' }, hint: { th: 'ติดด้านนอกตู้', en: 'Stick on the outside of the box' } },
  '2': { title: { th: 'QR สำรอง', en: 'Backup QR' }, hint: { th: 'เก็บไว้ในตู้', en: 'Keep inside the box' } },
};

/**
 * ใบพิมพ์ QR ของตู้ (D04) — A4 แนวตั้ง 1 หน้า ขาวดำ (ซ่อนบนจอ)
 * - ขนาดทุกอย่างใช้ mm / pt (หน่วยกระดาษจริง) ไม่ใช้สเกลหน้าจอ
 * - @page margin 0 → เบราว์เซอร์ไม่มีที่พิมพ์หัว-ท้ายกระดาษ (วันที่ / URL)
 * - encapsulation None: ต้องซ่อนเนื้อหาอื่นของแอปออกจากผังกระดาษ (กันหน้าที่ 2)
 *   สไตล์ถูกถอดเมื่อออกจากหน้านี้ จึงไม่กระทบใบพิมพ์หน้าอื่น
 * - ชิ้นที่ตัดไปติดมีคำเท่าที่จำเป็น (ชื่อ QR + รหัส) คำอธิบายการติดอยู่ท้ายกระดาษนอกรอยตัด
 * - ป้ายกล้องพิมพ์ทั้งไทยและอังกฤษเสมอ เพราะเป็นป้ายติดหน้าบ้านให้คนทั่วไปอ่าน
 */
@Component({
  selector: 'app-box-print-sheet',
  imports: [QrImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { '[class.bs-three]': '!!activation()' },
  template: `
    <header class="bs-head">
      <div>
        <p class="bs-brand">Smart Mailbox</p>
        <p class="bs-house">
          @if (houseNo(); as h) {
            {{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ h }}
          } @else {
            {{ i18n.t({ th: 'ยังไม่ผูกบ้าน', en: 'Not bound to a house' }) }}
          }
        </p>
      </div>
      <p class="bs-box">{{ i18n.t({ th: 'รหัสตู้', en: 'Box ID' }) }}<strong>{{ boxId() }}</strong></p>
    </header>

    <div class="bs-cards">
      @for (c of cards(); track c.qr.id) {
        <div class="bs-cut">
          <span class="bs-scissors" aria-hidden="true">&#9986;&#xFE0E;</span>
          <figure class="bs-card">
            <figcaption>{{ i18n.t(c.title) }}</figcaption>
            <app-qr-image [text]="c.qr.url" level="H" [label]="i18n.t(c.title)" />
            <p class="bs-code">{{ c.qr.print_code }}</p>
          </figure>
        </div>
      }
    </div>

    @if (activation(); as a) {
      <div class="bs-cut">
        <span class="bs-scissors" aria-hidden="true">&#9986;&#xFE0E;</span>
        <figure class="bs-card bs-activate">
          <app-qr-image [text]="a.url" level="H" [label]="i18n.t({ th: 'QR เปิดใช้ตู้', en: 'Activation QR' })" />
          <div>
            <figcaption>{{ i18n.t({ th: 'QR เปิดใช้ตู้', en: 'Activation QR' }) }}</figcaption>
            <p class="bs-code">{{ a.print_code }}</p>
          </div>
        </figure>
      </div>
    }

    <div class="bs-cut bs-cut-sign">
      <span class="bs-scissors" aria-hidden="true">&#9986;&#xFE0E;</span>
      <section class="bs-cctv">
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <path d="M4 16 50 6l6 22-46 10z" />
          <path d="m52 12 9 2-3 12-3 1z" />
          <path d="M22 37h10v9h-8L14 56H10V42h6v7l6-6z" />
          <circle cx="42" cy="18" r="5" fill="#fff" />
        </svg>
        <div>
          <p class="bs-cctv-th" lang="th">พื้นที่นี้มีการติดตั้งกล้องวงจรปิด</p>
          <p class="bs-cctv-en" lang="en">CCTV in operation in this area</p>
        </div>
      </section>
    </div>

    <footer class="bs-guide">
      <p class="bs-guide-title">{{ i18n.t({ th: 'ตัดตามรอยประ แล้วนำไปใช้ดังนี้', en: 'Cut along the dashed lines, then:' }) }}</p>
      <ul>
        @for (c of cards(); track c.qr.id) {
          <li><strong>{{ i18n.t(c.title) }}</strong> — {{ i18n.t(c.hint) }}</li>
        }
        @if (activation()) {
          <li><strong>{{ i18n.t({ th: 'QR เปิดใช้ตู้', en: 'Activation QR' }) }}</strong> — {{ i18n.t({ th: 'มอบให้เจ้าของบ้าน ไม่ติดหน้าตู้', en: 'Hand to the owner. Do not stick on the box.' }) }}</li>
        }
        <li><strong>{{ i18n.t({ th: 'ป้ายกล้องวงจรปิด', en: 'CCTV sign' }) }}</strong> — {{ i18n.t({ th: 'ติดในจุดที่มองเห็นชัด', en: 'Stick where it is clearly visible' }) }}</li>
      </ul>
    </footer>
  `,
  styles: `
    app-box-print-sheet {
      display: none;
    }
    @media print {
      @page {
        size: A4 portrait;
        margin: 0;
      }
      html,
      body {
        margin: 0 !important;
        padding: 0 !important;
        min-block-size: 0 !important;
        block-size: auto !important;
        background: #fff !important;
      }
      /* เหลือในผังกระดาษเฉพาะใบพิมพ์กับกล่องที่ครอบมันอยู่ */
      body *:not(:has(app-box-print-sheet)):not(app-box-print-sheet):not(app-box-print-sheet *) {
        display: none !important;
      }
      body *:has(app-box-print-sheet) {
        display: block !important;
        position: static !important;
        margin: 0 !important;
        padding: 0 !important;
        border: 0 !important;
        min-block-size: 0 !important;
        block-size: auto !important;
        max-inline-size: none !important;
        inline-size: auto !important;
        overflow: visible !important;
        transform: none !important;
      }
      app-box-print-sheet,
      app-box-print-sheet * {
        visibility: visible;
        box-sizing: border-box;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      app-box-print-sheet {
        display: flex;
        flex-direction: column;
        gap: 6mm;
        inline-size: 210mm;
        /* เตี้ยกว่า A4 (297mm) 1mm กันการปัดเศษดันไปหน้าที่ 2 */
        block-size: 296mm;
        overflow: hidden;
        padding: 12mm;
        background: #fff;
        color: #000;
        line-height: 1.35;
        text-align: center;
        p,
        figure,
        figcaption {
          margin: 0;
        }
      }
      .bs-head {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 6mm;
        padding-block-end: 4mm;
        border-block-end: 1.2mm solid #000;
        text-align: start;
        > div {
          min-inline-size: 0;
        }
      }
      .bs-brand {
        font-size: 12pt;
        font-weight: 600;
      }
      .bs-house {
        font-size: 24pt;
        font-weight: 700;
        overflow-wrap: anywhere;
      }
      .bs-box {
        flex: none;
        text-align: end;
        font-size: 10pt;
        strong {
          display: block;
          font-size: 18pt;
          white-space: nowrap;
        }
      }
      .bs-cards {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6mm;
      }
      /* รอยตัด: เว้นขอบขาว 3mm รอบชิ้นงาน ตัดเบี้ยวเล็กน้อยก็ไม่โดนกรอบ */
      .bs-cut {
        position: relative;
        padding: 3mm;
        border: 0.35mm dashed #000;
      }
      .bs-scissors {
        position: absolute;
        inset-block-start: -3.4mm;
        inset-inline-start: 5mm;
        padding-inline: 1mm;
        background: #fff;
        font-size: 13pt;
        line-height: 6.4mm;
      }
      .bs-card {
        border: 0.6mm solid #000;
        border-radius: 3mm;
        overflow: hidden;
        figcaption {
          background: #000;
          color: #fff;
          padding: 2mm;
          font-size: 18pt;
          font-weight: 700;
        }
        app-qr-image {
          inline-size: 80mm;
          margin: 2mm auto 0;
        }
        .bs-code {
          font-family: 'JetBrains Mono', ui-monospace, monospace;
          font-size: 22pt;
          font-weight: 700;
          letter-spacing: 0.06em;
          white-space: nowrap;
          padding-block-end: 2mm;
        }
      }
      .bs-activate {
        display: flex;
        align-items: center;
        text-align: start;
        app-qr-image {
          flex: none;
          inline-size: 40mm;
          margin: 1mm 4mm;
        }
        > div {
          flex: 1;
          align-self: stretch;
          display: flex;
          flex-direction: column;
          justify-content: center;
          border-inline-start: 0.6mm solid #000;
          text-align: center;
        }
        figcaption {
          background: none;
          color: #000;
          padding: 0;
          font-size: 16pt;
        }
      }
      /* ป้ายเล็กแยกต่างหาก: กว้างพอดีข้อความ ตัดตามกรอบไปติดได้ */
      .bs-cut-sign {
        align-self: center;
      }
      .bs-cctv {
        display: flex;
        align-items: center;
        gap: 3.5mm;
        padding: 2.5mm 5mm;
        border: 1mm solid #000;
        border-radius: 2mm;
        svg {
          flex: none;
          inline-size: 16mm;
          block-size: 16mm;
          fill: #000;
        }
      }
      .bs-cctv-th {
        font-size: 14pt;
        font-weight: 700;
        white-space: nowrap;
      }
      .bs-cctv-en {
        margin-block-start: 1mm !important;
        padding-block-start: 1mm;
        border-block-start: 0.3mm solid #000;
        font-size: 8pt;
        font-weight: 600;
      }
      /* มี QR เปิดใช้ตู้ (3 ดวง): ย่อ QR และระยะห่างให้ยังจบในหน้าเดียว */
      app-box-print-sheet.bs-three {
        gap: 4.5mm;
        padding-block: 9mm;
        .bs-card app-qr-image {
          inline-size: 70mm;
        }
        .bs-activate app-qr-image {
          inline-size: 34mm;
        }
      }
      .bs-guide {
        margin-block-start: auto;
        padding-block-start: 3mm;
        border-block-start: 0.3mm solid #000;
        text-align: start;
        font-size: 11pt;
        ul {
          margin: 1mm 0 0;
          padding-inline-start: 6mm;
        }
      }
      .bs-guide-title {
        font-weight: 700;
      }
    }
  `,
})
export class AdminBoxPrintSheet {
  protected readonly i18n = inject(I18n);
  readonly boxId = input.required<string>();
  readonly houseNo = input<string | null>();
  readonly qr = input.required<Qr[]>();

  /** QR หน้าตู้ + QR สำรอง ที่ใช้งานอยู่ เรียงหน้าตู้ก่อนเสมอ */
  protected readonly cards = computed(() =>
    (['1', '2'] as const).flatMap((s) => {
      const qr = this.qr().find((q) => q.status === 'active' && String(q.slot) === s);
      return qr ? [{ qr, ...CARD[s] }] : [];
    }),
  );
  /** QR เปิดใช้ตู้ มีเฉพาะตอนยังไม่ถูกใช้ */
  protected readonly activation = computed(() => this.qr().find((q) => q.status === 'active' && q.slot === 'activate'));
}
