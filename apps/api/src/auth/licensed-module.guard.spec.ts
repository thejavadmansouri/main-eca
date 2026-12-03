import { LicensedModuleGuard, routeModules } from './licensed-module.guard';
import { PATH_METADATA } from '@nestjs/common/constants';
import { ExecutionContext } from '@nestjs/common';
import { CompaniesService } from '../companies/companies.service';

describe('installation module licensing', () => {
  const original = process.env.KARDO_LICENSE_COMPANY_ID;
  afterEach(() => {
    if (original === undefined) delete process.env.KARDO_LICENSE_COMPANY_ID;
    else process.env.KARDO_LICENSE_COMPANY_ID = original;
  });
  function request(controller:string, route:string, method='GET') {
    class Controller {}
    function handler() {}
    Reflect.defineMetadata(PATH_METADATA,controller,Controller);
    Reflect.defineMetadata(PATH_METADATA,route,handler);
    return {getClass:()=>Controller,getHandler:()=>handler,switchToHttp:()=>({getRequest:()=>({method,params:{id:'customer'}})})} as unknown as ExecutionContext;
  }
  it('uses the server company and denies other modules and contract changes',async()=>{
    process.env.KARDO_LICENSE_COMPANY_ID='customer';
    const activeModules=jest.fn().mockResolvedValue({modules:['inventory']});
    const guard=new LicensedModuleGuard({activeModules} as unknown as CompaniesService);
    await expect(guard.canActivate(request('reports','low-stock'))).resolves.toBe(true);
    expect(activeModules).toHaveBeenCalledWith('customer');
    expect(routeModules('appointments','events')).toEqual(['appointments']);
    await expect(guard.canActivate(request('reports','periodic-profit'))).rejects.toThrow();
    await expect(guard.canActivate(request('hr','employees'))).rejects.toThrow();
    await expect(guard.canActivate(request('appointments','events'))).rejects.toThrow();
    await expect(guard.canActivate(request('companies',':id/module-contracts','POST'))).rejects.toThrow();
    activeModules.mockResolvedValue({modules:['appointments']});
    await expect(guard.canActivate(request('appointments','events'))).resolves.toBe(true);
    activeModules.mockResolvedValue({modules:[]});
    await expect(guard.canActivate(request('reports','low-stock'))).rejects.toThrow();
  });
  it('retains developer access and rejects an empty installation binding',async()=>{
    const guard=new LicensedModuleGuard({} as CompaniesService);
    delete process.env.KARDO_LICENSE_COMPANY_ID;
    await expect(guard.canActivate(request('hr','employees'))).resolves.toBe(true);
    process.env.KARDO_LICENSE_COMPANY_ID='';
    await expect(guard.canActivate(request('hr','employees'))).rejects.toThrow();
  });
});
