import { jsPDF } from 'jspdf';
import {
  buildReportPdfFilename,
  computeChartNiceMax,
  formatCompactGbp,
  type AccountReportData,
} from './report';
import {
  formatCurrency,
  formatDisplayDate,
  getActivityMethodLabel,
  getActivityTypeLabel,
} from './validation';

const PAGE_W = 210; // A4 portrait width (mm)
const PAGE_H = 297; // A4 portrait height (mm)
const MARGIN_X = 14;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const BOTTOM_LIMIT = PAGE_H - 18;

type RgbColor = readonly [number, number, number];

const COLORS = {
  ink: [17, 24, 39] as RgbColor, // gray-900
  secondary: [75, 85, 99] as RgbColor, // gray-600
  muted: [107, 114, 128] as RgbColor, // gray-500
  border: [229, 231, 235] as RgbColor, // gray-200
  surfaceAlt: [250, 250, 249] as RgbColor, // subtle warm tint
  yellowSoft: [254, 249, 195] as RgbColor, // yellow-100
  yellowBar: [234, 179, 8] as RgbColor, // yellow-500
  yellowDark: [133, 77, 14] as RgbColor, // yellow-800
  yellowHeader: [253, 224, 71] as RgbColor, // yellow-300
  slateBar: [71, 85, 105] as RgbColor, // slate-600
  emerald: [5, 150, 105] as RgbColor, // emerald-600
  closedGray: [156, 163, 175] as RgbColor, // gray-400
  white: [255, 255, 255] as RgbColor,
};

function setTextRgb(doc: jsPDF, color: RgbColor) {
  doc.setTextColor(color[0], color[1], color[2]);
}

function setFillRgb(doc: jsPDF, color: RgbColor) {
  doc.setFillColor(color[0], color[1], color[2]);
}

function sanitizePdfText(raw: string): string {
  // Keep ASCII + Latin-1 / WinAnsi characters supported by built-in Helvetica (including £, ·, —).
  return raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014]/g, '')
    .trim();
}

function truncateText(doc: jsPDF, text: string, maxWidth: number): string {
  const clean = sanitizePdfText(text);
  if (!clean) return '';
  if (doc.getTextWidth(clean) <= maxWidth) return clean;
  let truncated = clean;
  while (truncated.length > 1 && doc.getTextWidth(`${truncated}...`) > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return `${truncated.trimEnd()}...`;
}

function ensurePageSpace(doc: jsPDF, currentY: number, requiredHeight: number): number {
  if (currentY + requiredHeight <= BOTTOM_LIMIT) return currentY;
  doc.addPage();
  return 18;
}

function drawSectionHeading(doc: jsPDF, title: string, y: number): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.ink);
  doc.text(title, MARGIN_X, y);
  return y + 4.5;
}

function drawMonthlyBarChart(doc: jsPDF, report: AccountReportData, startY: number): number {
  const chartCardH = 74;
  let y = ensurePageSpace(doc, startY, chartCardH + 10);

  y = drawSectionHeading(doc, 'Monthly payments in & out', y);

  // Outer card
  doc.setFillColor(...COLORS.white);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN_X, y, CONTENT_W, chartCardH, 2, 2, 'FD');

  // Legend top-right inside card
  const legendY = y + 6.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.secondary);

  doc.setFillColor(...COLORS.slateBar);
  doc.rect(MARGIN_X + CONTENT_W - 68, legendY - 2.3, 2.8, 2.8, 'F');
  doc.text('Paid out (Loans)', MARGIN_X + CONTENT_W - 63.5, legendY);

  doc.setFillColor(...COLORS.yellowBar);
  doc.rect(MARGIN_X + CONTENT_W - 35, legendY - 2.3, 2.8, 2.8, 'F');
  doc.text('Paid in (Repaid)', MARGIN_X + CONTENT_W - 30.5, legendY);

  doc.setFontSize(7.2);
  doc.setTextColor(...COLORS.muted);
  doc.text(
    `${report.months.length} month${report.months.length === 1 ? '' : 's'} (${report.months[0]?.label ?? ''} to ${report.months[report.months.length - 1]?.label ?? ''})`,
    MARGIN_X + 5,
    legendY,
  );

  const plotLeft = MARGIN_X + 17;
  const plotRight = MARGIN_X + CONTENT_W - 5;
  const plotTop = y + 13;
  const plotBottom = y + chartCardH - 12;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const niceMax = computeChartNiceMax(report.maxMonthlyValue);

  // Horizontal gridlines & Y-axis labels
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  for (let step = 0; step <= 4; step += 1) {
    const ratio = step / 4;
    const lineY = plotBottom - ratio * plotH;
    const value = niceMax * ratio;

    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(step === 0 ? 0.35 : 0.18);
    doc.line(plotLeft, lineY, plotRight, lineY);

    doc.setTextColor(...COLORS.muted);
    doc.text(formatCompactGbp(value), plotLeft - 2, lineY + 1, { align: 'right' });
  }

  // Bars
  const count = Math.max(1, report.months.length);
  const slotW = plotW / count;
  const groupW = Math.min(slotW * 0.72, 16);
  const barGap = count > 80 ? 0.1 : count > 24 ? 0.25 : 0.6;
  const barW = Math.max(0.22, (groupW - barGap) / 2);

  // Decide X-axis label stride so labels never overlap
  const maxLabels = Math.max(2, Math.floor(plotW / 12));
  const labelStride = Math.max(1, Math.ceil(count / maxLabels));

  report.months.forEach((month, idx) => {
    const centerX = plotLeft + slotW * idx + slotW / 2;
    const outH = niceMax > 0 ? (month.paidOut / niceMax) * plotH : 0;
    const inH = niceMax > 0 ? (month.paidIn / niceMax) * plotH : 0;

    if (outH > 0) {
      doc.setFillColor(...COLORS.slateBar);
      doc.rect(centerX - barW - barGap / 2, plotBottom - Math.max(outH, 0.5), barW, Math.max(outH, 0.5), 'F');
    }
    if (inH > 0) {
      doc.setFillColor(...COLORS.yellowBar);
      doc.rect(centerX + barGap / 2, plotBottom - Math.max(inH, 0.5), barW, Math.max(inH, 0.5), 'F');
    }

    const isFirst = idx === 0;
    const isLast = idx === count - 1;
    const shouldLabel = isFirst || isLast || (idx % labelStride === 0 && count - 1 - idx >= Math.ceil(labelStride * 0.6));

    if (shouldLabel) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      doc.setTextColor(...COLORS.muted);
      doc.text(month.shortLabel, centerX, plotBottom + 4.8, { align: 'center' });
    }
  });

  if (report.maxMonthlyValue === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.muted);
    doc.text('No payments recorded in this date range.', plotLeft + plotW / 2, plotTop + plotH / 2, {
      align: 'center',
    });
  }

  return y + chartCardH + 8;
}

function drawMonthlyTable(doc: jsPDF, report: AccountReportData, startY: number): number {
  let y = ensurePageSpace(doc, startY, 26);
  y = drawSectionHeading(doc, 'Monthly breakdown', y);

  const cols = [
    { label: 'Month', width: 42, align: 'left' as const },
    { label: 'Paid out (Loans)', width: 35, align: 'right' as const },
    { label: 'Paid in (Repaid)', width: 35, align: 'right' as const },
    { label: 'Net change', width: 34, align: 'right' as const },
    { label: 'Ending balance', width: CONTENT_W - 146, align: 'right' as const },
  ];

  const drawHeader = (rowY: number): number => {
    doc.setFillColor(...COLORS.surfaceAlt);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.2);
    doc.rect(MARGIN_X, rowY, CONTENT_W, 7, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.secondary);
    let x = MARGIN_X;
    for (const col of cols) {
      const tx = col.align === 'right' ? x + col.width - 2.5 : x + 2.5;
      doc.text(col.label, tx, rowY + 4.7, { align: col.align });
      x += col.width;
    }
    return rowY + 7;
  };

  y = drawHeader(y);

  const rowH = 6.2;
  report.months.forEach((month, idx) => {
    if (y + rowH > BOTTOM_LIMIT) {
      doc.addPage();
      y = 18;
      y = drawHeader(y);
    }

    if (idx % 2 === 1) {
      doc.setFillColor(252, 252, 251);
      doc.rect(MARGIN_X, y, CONTENT_W, rowH, 'F');
    }
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.15);
    doc.line(MARGIN_X, y + rowH, MARGIN_X + CONTENT_W, y + rowH);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    let x = MARGIN_X;

    doc.setTextColor(...COLORS.ink);
    doc.text(month.label, x + 2.5, y + 4.2);
    x += cols[0].width;

    setTextRgb(doc, month.paidOut > 0 ? COLORS.ink : COLORS.muted);
    doc.text(month.paidOut > 0 ? formatCurrency(month.paidOut) : '-', x + cols[1].width - 2.5, y + 4.2, {
      align: 'right',
    });
    x += cols[1].width;

    setTextRgb(doc, month.paidIn > 0 ? COLORS.yellowDark : COLORS.muted);
    doc.text(month.paidIn > 0 ? formatCurrency(month.paidIn) : '-', x + cols[2].width - 2.5, y + 4.2, {
      align: 'right',
    });
    x += cols[2].width;

    const netPrefix = month.balanceDelta > 0 ? '+' : '';
    doc.setTextColor(...COLORS.secondary);
    doc.text(
      month.balanceDelta === 0 ? '-' : `${netPrefix}${formatCurrency(month.balanceDelta)}`,
      x + cols[3].width - 2.5,
      y + 4.2,
      { align: 'right' },
    );
    x += cols[3].width;

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...COLORS.ink);
    doc.text(formatCurrency(month.endingBalance), x + cols[4].width - 2.5, y + 4.2, {
      align: 'right',
    });

    y += rowH;
  });

  // Totals footer row
  if (y + 7.5 > BOTTOM_LIMIT) {
    doc.addPage();
    y = 18;
    y = drawHeader(y);
  }
  doc.setFillColor(...COLORS.yellowSoft);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.2);
  doc.rect(MARGIN_X, y, CONTENT_W, 7.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  let txX = MARGIN_X;
  doc.setTextColor(...COLORS.ink);
  doc.text('Total', txX + 2.5, y + 4.8);
  txX += cols[0].width;

  doc.text(formatCurrency(report.totalPaidOut), txX + cols[1].width - 2.5, y + 4.8, {
    align: 'right',
  });
  txX += cols[1].width;

  doc.setTextColor(...COLORS.yellowDark);
  doc.text(formatCurrency(report.totalPaidIn), txX + cols[2].width - 2.5, y + 4.8, {
    align: 'right',
  });
  txX += cols[2].width;

  const totalNetPrefix = report.netBalance > 0 ? '+' : '';
  doc.setTextColor(...COLORS.ink);
  doc.text(`${totalNetPrefix}${formatCurrency(report.netBalance)}`, txX + cols[3].width - 2.5, y + 4.8, {
    align: 'right',
  });
  txX += cols[3].width;

  doc.text(formatCurrency(report.remainingBalance), txX + cols[4].width - 2.5, y + 4.8, {
    align: 'right',
  });

  return y + 14;
}

function drawTransactionsTable(doc: jsPDF, report: AccountReportData, startY: number): number {
  let y = ensurePageSpace(doc, startY, 26);
  y = drawSectionHeading(doc, `Transactions (${report.items.length})`, y);

  if (report.items.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.muted);
    doc.text('No transactions recorded on this account.', MARGIN_X, y + 4);
    return y + 12;
  }

  const cols = [
    { label: 'Date', width: 28, align: 'left' as const },
    { label: 'Type', width: 27, align: 'left' as const },
    { label: 'Method', width: 27, align: 'left' as const },
    { label: 'Note', width: CONTENT_W - 112, align: 'left' as const },
    { label: 'Amount', width: 30, align: 'right' as const },
  ];

  const drawHeader = (rowY: number): number => {
    doc.setFillColor(...COLORS.surfaceAlt);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.2);
    doc.rect(MARGIN_X, rowY, CONTENT_W, 7, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.secondary);
    let x = MARGIN_X;
    for (const col of cols) {
      const tx = col.align === 'right' ? x + col.width - 2.5 : x + 2.5;
      doc.text(col.label, tx, rowY + 4.7, { align: col.align });
      x += col.width;
    }
    return rowY + 7;
  };

  y = drawHeader(y);

  const rowH = 6.2;
  report.items.forEach((item, idx) => {
    if (y + rowH > BOTTOM_LIMIT) {
      doc.addPage();
      y = 18;
      y = drawHeader(y);
    }

    const isLoan = item.type === 'loan';
    if (idx % 2 === 1) {
      doc.setFillColor(252, 252, 251);
      doc.rect(MARGIN_X, y, CONTENT_W, rowH, 'F');
    }
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.15);
    doc.line(MARGIN_X, y + rowH, MARGIN_X + CONTENT_W, y + rowH);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    let x = MARGIN_X;

    doc.setTextColor(...COLORS.secondary);
    doc.text(formatDisplayDate(item.date), x + 2.5, y + 4.2);
    x += cols[0].width;

    setTextRgb(doc, isLoan ? COLORS.ink : COLORS.yellowDark);
    doc.text(getActivityTypeLabel(item), x + 2.5, y + 4.2);
    x += cols[1].width;

    doc.setTextColor(...COLORS.secondary);
    doc.text(truncateText(doc, getActivityMethodLabel(item), cols[2].width - 4), x + 2.5, y + 4.2);
    x += cols[2].width;

    doc.setTextColor(...COLORS.muted);
    doc.text(truncateText(doc, item.note || '-', cols[3].width - 4), x + 2.5, y + 4.2);
    x += cols[3].width;

    doc.setFont('helvetica', 'bold');
    setTextRgb(doc, isLoan ? COLORS.ink : COLORS.yellowDark);
    doc.text(
      `${isLoan ? '+' : '-'}${formatCurrency(item.amount)}`,
      x + cols[4].width - 2.5,
      y + 4.2,
      { align: 'right' },
    );

    y += rowH;
  });

  return y + 8;
}

export function exportAccountReportPdf(report: AccountReportData): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  // Top light-yellow brand bar
  doc.setFillColor(...COLORS.yellowHeader);
  doc.rect(0, 0, PAGE_W, 5, 'F');

  // Header metadata
  let y = 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.yellowDark);
  doc.text('LOANS  |  ACCOUNT REPORT', MARGIN_X, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.muted);
  doc.text(`Generated ${formatDisplayDate(report.generatedDate)}`, PAGE_W - MARGIN_X, y, {
    align: 'right',
  });

  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...COLORS.ink);
  doc.text(truncateText(doc, report.loan.counterparty, CONTENT_W - 28), MARGIN_X, y);

  // Status label top-right
  const statusLabel =
    report.loan.status === 'closed'
      ? 'CLOSED'
      : report.loan.status === 'paid'
        ? 'PAID OFF'
        : 'ACTIVE';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  const statusFill =
    report.loan.status === 'closed'
      ? [243, 244, 246]
      : report.loan.status === 'paid'
        ? [209, 250, 229]
        : COLORS.yellowSoft;
  const statusText =
    report.loan.status === 'closed'
      ? COLORS.secondary
      : report.loan.status === 'paid'
        ? [4, 120, 87]
        : COLORS.yellowDark;
  doc.setFillColor(statusFill[0], statusFill[1], statusFill[2]);
  doc.roundedRect(PAGE_W - MARGIN_X - 24, y - 4.8, 24, 6.2, 1.5, 1.5, 'F');
  doc.setTextColor(statusText[0], statusText[1], statusText[2]);
  doc.text(statusLabel, PAGE_W - MARGIN_X - 12, y - 0.6, { align: 'center' });

  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.secondary);
  const subtitleParts: string[] = [
    `Period: ${formatDisplayDate(report.startDate)} to ${formatDisplayDate(report.endDate)} (${report.endDateLabel})`,
  ];
  if (report.loan.title) {
    subtitleParts.unshift(sanitizePdfText(report.loan.title));
  }
  doc.text(truncateText(doc, subtitleParts.join('  |  '), CONTENT_W), MARGIN_X, y);

  if (report.loan.notes) {
    y += 4.8;
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(truncateText(doc, `Notes: ${report.loan.notes}`, CONTENT_W), MARGIN_X, y);
  }

  y += 6.5;

  // Overview KPI strip
  const kpiH = 22;
  const kpiW = CONTENT_W / 4;
  doc.setFillColor(...COLORS.white);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN_X, y, CONTENT_W, kpiH, 2, 2, 'FD');

  const kpis = [
    {
      label: 'Balance remaining',
      value: formatCurrency(report.remainingBalance),
      sub: report.isClosed ? 'Account closed' : report.loan.status === 'paid' ? 'Settled' : 'Outstanding',
      color: COLORS.ink,
    },
    {
      label: 'Total paid out (Lent)',
      value: formatCurrency(report.totalPaidOut),
      sub: `${report.loanTxCount} loan entr${report.loanTxCount === 1 ? 'y' : 'ies'}`,
      color: COLORS.ink,
    },
    {
      label: 'Total paid in (Repaid)',
      value: formatCurrency(report.totalPaidIn),
      sub: `${report.repaymentTxCount} repayment${report.repaymentTxCount === 1 ? '' : 's'}`,
      color: COLORS.yellowDark,
    },
    {
      label: 'Repayment progress',
      value: `${report.progress}%`,
      sub: `Avg ${formatCurrency(report.avgMonthlyPaidIn)}/mo in`,
      color:
        report.loan.status === 'paid'
          ? COLORS.emerald
          : report.isClosed
            ? COLORS.secondary
            : COLORS.ink,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const cellX = MARGIN_X + idx * kpiW;
    if (idx > 0) {
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.2);
      doc.line(cellX, y, cellX, y + kpiH);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.muted);
    doc.text(kpi.label, cellX + 4, y + 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    setTextRgb(doc, kpi.color);
    doc.text(kpi.value, cellX + 4, y + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...COLORS.muted);
    doc.text(kpi.sub, cellX + 4, y + 18);
  });

  y += kpiH + 4;

  // Progress bar beneath KPI strip
  doc.setFillColor(243, 244, 246);
  doc.roundedRect(MARGIN_X, y, CONTENT_W, 2.2, 1, 1, 'F');
  if (report.progress > 0) {
    const fillColor: RgbColor = report.isClosed
      ? COLORS.closedGray
      : report.loan.status === 'paid'
        ? COLORS.emerald
        : COLORS.yellowBar;
    setFillRgb(doc, fillColor);
    doc.roundedRect(MARGIN_X, y, (CONTENT_W * report.progress) / 100, 2.2, 1, 1, 'F');
  }

  y += 9;

  // Monthly Bar Graph
  y = drawMonthlyBarChart(doc, report, y);

  // Monthly Breakdown Table
  y = drawMonthlyTable(doc, report, y);

  // Full Transaction History Table
  drawTransactionsTable(doc, report, y);

  // Footer with page numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_X, PAGE_H - 12, PAGE_W - MARGIN_X, PAGE_H - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.muted);
    doc.text(
      `Loans  |  ${truncateText(doc, report.loan.counterparty, 90)}`,
      MARGIN_X,
      PAGE_H - 7.5,
    );
    doc.text(`Page ${p} of ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 7.5, {
      align: 'right',
    });
  }

  const filename = buildReportPdfFilename(report.loan, report.generatedDate);
  doc.save(filename);
  return filename;
}
