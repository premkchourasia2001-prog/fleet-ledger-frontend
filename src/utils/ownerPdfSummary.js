import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const fmtInr = (n) =>
  `Rs. ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Number(n) || 0)}`;

export function downloadOwnerSummaryPdf({
  ownerName = 'Fleet Owner',
  rangeLabel = 'Current Period',
  kpis = {},
  trips = [],
  expenses = [],
}) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  doc.setFontSize(18);
  doc.text('Fleet Ledger — Owner Summary Report', 40, 48);
  doc.setFontSize(10);
  doc.setTextColor(90);
  doc.text(`Owner: ${ownerName}   |   Range: ${rangeLabel}   |   Generated: ${new Date().toLocaleString('en-IN')}`, 40, 66);

  autoTable(doc, {
    startY: 84,
    head: [['Vehicles', 'Live Trips', 'Freight', 'Expenses', 'Net Profit', 'Pending Udhaar']],
    body: [[
      kpis.totalVehicles ?? 0,
      kpis.liveTrips ?? 0,
      fmtInr(kpis.freightEarningsInr),
      fmtInr(kpis.totalExpensesInr),
      fmtInr(kpis.netProfitInr),
      fmtInr(kpis.pendingUdhaarInr),
    ]],
  });

  if (trips.length) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 18,
      head: [['Trip', 'Route', 'Status', 'Freight', 'Cash Exp.', 'FASTag']],
      body: trips.map((t) => [
        `#${t.id ?? ''}`,
        t.routeLabel || `${t.origin ?? ''} -> ${t.destination ?? ''}`,
        t.status || '—',
        fmtInr(t.freightAmountInr),
        fmtInr(t.cashExpensesInr),
        fmtInr(t.fastagTollsInr),
      ]),
    });
  }

  if (expenses.length) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 18,
      head: [['Time', 'Type', 'Details', 'Amount', 'Odometer', 'Flag']],
      body: expenses.map((e) => [
        e.timestampLabel || e.timestamp || '—',
        e.type || '—',
        e.details || '—',
        fmtInr(e.amountInr),
        e.odometerKm != null ? `${e.odometerKm} km` : '—',
        e.flagged ? 'FLAG [!]' : 'OK',
      ]),
    });
  }

  doc.save(`fleet-ledger-owner-summary-${Date.now()}.pdf`);
}