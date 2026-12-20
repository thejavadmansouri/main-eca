import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { CompaniesService } from '../companies/companies.service';

const domains: Record<string,string> = {
  vouchers:'accounting', treasury:'treasury', purchases:'purchase', suppliers:'purchase', crm:'crm', 'customer-club':'crm', appointments:'appointments',
  hr:'hr', manufacturing:'production', 'wood-industry':'production', 'design-library':'production', 'part-catalog':'production', 'studio-agent':'production', mcp:'production',
  shop:'shop', 'online-orders':'shop', 'site-admin':'shop', banners:'shop', coupons:'shop', 'review-moderation':'shop',
  'shipping-zones':'shop', 'stock-notify':'shop', sync:'shop', repairs:'sales', sales:'sales',
  inventory:'inventory', 'inventory-count':'inventory', 'inventory-transfer':'inventory', 'inventory-session':'inventory',
  barcode:'inventory', warehouses:'inventory', locations:'inventory', 'location-types':'inventory', 'location-builder':'inventory',
  labels:'inventory', shortages:'inventory', drivers:'inventory', 'product-requests':'inventory', mobile:'inventory',
};
const shared = new Set(['', '/', 'auth','companies','users','notifications','work-tasks','shop-settings','products','categories','brands',
  'admin/product-images','vehicle-models','custom-fields','uploads','sms','print-jobs','probe','login-probe']);

const OPERATIONAL_MODULES = [
  'accounting',
  'treasury',
  'inventory',
  'purchase',
  'sales',
  'crm',
  'hr',
  'production',
  'appointments',
];

export function routeModules(controller:string, route:string): string[] {
  if (route === "sitemap.xml" || route === "robots.txt") return ["shop"];
  if (shared.has(controller)) return [];
  if (controller === 'office') return OPERATIONAL_MODULES;
  if (controller === 'dashboard') {
    if (route === 'unified-calendar') return ['appointments', 'hr', 'production'];
    if (route === 'unified-operational-report') {
      return ['production', 'hr', 'inventory', 'sales', 'accounting', 'treasury'];
    }
    return OPERATIONAL_MODULES;
  }
  if (controller === 'sales') {
    if (/^(receipts|payouts|cheques|receivables|debtors|customer-balances)/.test(route) || route.endsWith('/cheques')) return ['treasury'];
    if (/\/(full-statement|statement|opening-balance|adjust)$/.test(route) && route.startsWith('customers/')) return ['accounting'];
    if (/^customer/.test(route)) return ['sales','crm','treasury','accounting'];
  }
  if (controller === 'reports') {
    if (route === 'low-stock') return ['inventory'];
    if (route === 'cheques' || route === 'debtors') return ['treasury','accounting'];
    if (route === 'periodic-profit') return ['accounting'];
    return ['sales'];
  }
  if (controller === 'mobile' && route.startsWith('blank-quotations')) return ['sales'];
  if (controller === 'client-portal') return [route === 'estimate-cutting' ? 'production' : route === 'statement' ? 'accounting' : 'crm'];
  if (controller.startsWith('appointments')) return ['appointments'];
  if (controller === 'imports') return ['inventory'];
  if (controller === 'export') {
    if (route === 'maintenance.xlsx') return ['production'];
    if (route === 'inventory.xlsx' || route === 'kardex.xlsx') return ['inventory'];
    if (route === 'invoices.xlsx') return ['sales'];
    if (route === 'vouchers.xlsx') return ['accounting'];
    return ['__unmapped__'];
  }
  if (controller === 'integrations') {
    return route === 'bi/metrics' ? ['accounting'] : ['shop'];
  }
  if (controller === 'backups') return [];
  return [domains[controller] ?? '__unmapped__'];
}

@Injectable()
export class LicensedModuleGuard implements CanActivate {
  constructor(private companies: CompaniesService) {}
  async canActivate(context:ExecutionContext) {
    const id = process.env.KARDO_LICENSE_COMPANY_ID;
    if (id === undefined) return true;
    if (!id.trim()) throw new ForbiddenException('شناسهٔ نصب تنظیم نشده است');
    const controller = Reflect.getMetadata(PATH_METADATA, context.getClass()) ?? '';
    const route = Reflect.getMetadata(PATH_METADATA, context.getHandler()) ?? '';
    const request = context.switchToHttp().getRequest();
    if (controller === 'companies' && (route.includes('module-contracts') || route.endsWith('active-modules')) && request.params?.id !== id.trim())
      throw new ForbiddenException('قرارداد متعلق به این نصب نیست');
    if (controller === 'companies' && route.includes('module-contracts') && request.method !== 'GET')
      throw new ForbiddenException('تغییر قرارداد فقط در مدیریت فروش کاردو مجاز است');
    const required = routeModules(controller, route);
    if (!required.length) return true;
    const { modules } = await this.companies.activeModules(id.trim());
    if (required.some(code => modules.includes(code))) return true;
    throw new ForbiddenException('این قابلیت در قرارداد فعال این نصب وجود ندارد');
  }
}
