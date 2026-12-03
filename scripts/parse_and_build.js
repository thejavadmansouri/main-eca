const fs = require('fs');
const path = require('path');

const svgSourcePath = 'C:/Users/K/Downloads/MDF-workshop-end-to-end-process (1).svg';
const svg = fs.readFileSync(svgSourcePath, 'utf8');

console.log('Original SVG size:', svg.length);

// Let's inspect the sections
const sections = [
  { id: 'sec-a', name: 'الف) ورود کالا و انبار (WMS)', color: '#3b82f6' },
  { id: 'sec-b', name: 'ب) ورود مشتری و ثبت سفارش (B2B و B2C)', color: '#f59e0b' },
  { id: 'sec-c', name: 'پ) برنامه‌ریزی تولید و صدور Job Card', color: '#10b981' },
  { id: 'sec-d', name: 'ت) تولید روی خط (ایستگاه‌های ماشین‌کاری و نجاری)', color: '#8b5cf6' },
  { id: 'sec-e', name: 'ج) اتاق رنگ و خشک‌کن (نقطه تمایز سیستم)', color: '#ec4899' },
  { id: 'sec-f', name: 'ث) کنترل کیفیت، بسته‌بندی، تحویل و تسویه', color: '#06b6d4' },
  { id: 'sec-g', name: 'ح) موتورهای همیشه فعال (هزینه، پرسنل، زیرساخت)', color: '#64748b' },
];

console.log('Sections defined:', sections.length);
