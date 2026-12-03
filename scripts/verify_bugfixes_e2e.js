const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('--- 1. Testing Public Tracking Endpoint (No Auth) ---');
  const trackingToken = 'TRK-MIRZAYI-03-Z52ZB';
  const trackRes = await fetch(`http://localhost:3000/wood-industry/public/track/${trackingToken}`);
  console.log('Public track status:', trackRes.status);
  const trackData = await trackRes.json();
  console.log('Track project:', trackData.projectTitle, '| Stage:', trackData.currentStage, '| Progress:', trackData.progressPercent);

  if (trackRes.status !== 200) {
    throw new Error('Public tracking failed with status ' + trackRes.status);
  }

  console.log('\n--- 2. Testing Stage Advance with Auto-Progress Calculation ---');
  // Log in as admin
  const loginRes = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const { access_token } = await loginRes.json();

  // Test advancing ORD-MIRZAYI-01 from CUTTING (15%) to EDGE_BANDING (should become 30%)
  const order1 = await prisma.productionOrder.findFirst({ where: { code: 'ORD-MIRZAYI-01' } });
  console.log('Order 1 before advance:', order1.code, '| Stage:', order1.currentStage, '| Progress:', order1.progressPercent);

  const advRes = await fetch(`http://localhost:3000/wood-industry/orders/${order1.id}/advance-stage`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + access_token
    },
    body: JSON.stringify({
      stage: 'EDGE_BANDING',
      operatorName: 'استاد بهروز نجارزاده',
      notes: 'برش قطعات با اره اصلی فرود انجام شد؛ ارسال به دستگاه لبه‌چسبان'
    })
  });
  const advData = await advRes.json();
  console.log('Order 1 after advance to EDGE_BANDING:');
  console.log('Stage:', advData.currentStage, '| Progress:', advData.progressPercent, '% (Auto-calculated!)');

  if (advData.progressPercent !== 30) {
    throw new Error('Expected progressPercent 30, got: ' + advData.progressPercent);
  }

  console.log('\n--- 3. Testing Public Signature & Completion ---');
  // Test signing for ORD-MIRZAYI-02 via trackingToken
  const order2 = await prisma.productionOrder.findFirst({ where: { code: 'ORD-MIRZAYI-02' } });
  console.log('Order 2 trackingToken:', order2.trackingToken);

  const sigRes = await fetch(`http://localhost:3000/wood-industry/public/track/${order2.trackingToken}/signature`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      signatureData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      signerName: 'مهندس میرزایی تست اصلی',
      notes: 'تحویل کار خدمات برش و شیارزنی در محل کارگاه'
    })
  });
  const sigData = await sigRes.json();
  console.log('Signature response:', sigData);

  const order2After = await prisma.productionOrder.findUnique({ where: { id: order2.id } });
  console.log('Order 2 status after sign:');
  console.log('Stage:', order2After.currentStage, '| Status:', order2After.status, '| Progress:', order2After.progressPercent, '| SignedAt:', order2After.customerSignedAt);

  if (order2After.status !== 'COMPLETED' || order2After.progressPercent !== 100) {
    throw new Error('Order 2 should be COMPLETED with 100% progress!');
  }

  console.log('\n--- 4. Checking Matrix Report API ---');
  const matrixRes = await fetch('http://localhost:3000/wood-industry/matrix-report', {
    headers: { 'Authorization': 'Bearer ' + access_token }
  });
  const matrixData = await matrixRes.json();
  const mirzayiRows = matrixData.filter(r => r.customerName && r.customerName.includes('میرزایی'));
  console.log(`Found ${mirzayiRows.length} Mirzayi orders in matrix:`);
  mirzayiRows.forEach(r => {
    console.log(`- ${r.orderCode}: ${r.currentStage} (${r.progressPercent}%) - ${r.projectTitle}`);
  });

  console.log('\nALL BUG FIXES VERIFIED SUCCESSFULLY IN DATABASE AND API!');
  process.exit(0);
}

main().catch(err => {
  console.error('Verification failed:', err);
  process.exit(1);
});
