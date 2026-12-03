"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function VehicleModelsRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/admin/products");
  }, [router]);

  return (
    <div className="flex h-64 items-center justify-center text-muted-foreground text-sm">
      در حال انتقال به کاتالوگ محصولات و کالاها...
    </div>
  );
}
