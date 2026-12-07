-- رابطهٔ پرسنل مسئول برنامهٔ سرویس
ALTER TABLE "MachineServicePlan" ADD CONSTRAINT "MachineServicePlan_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
