"use client";

import { useState } from "react";
import { DownloadIcon, FlaskConicalIcon, ReceiptTextIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LocationSelector } from "@/components/layout/location-selector";
import { ServiceTypeSelector } from "@/components/layout/service-type-selector";
import { AdminCard, adminPrimaryButtonClass } from "@/components/admin/admin-ui";
import { SERVICE_TYPES, type ServiceType } from "@/lib/constants/service-types";
import type { Location } from "@/types/location";

// Choose what to export — the test catalog, or one location + service
// type's current price list (same column schema the import pipeline
// reads, so it round-trips). Always built fresh from the database.
export function ExportOptions({ locations }: { locations: Location[] }) {
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [serviceType, setServiceType] = useState<ServiceType>(SERVICE_TYPES[0]);

  const priceListHref = locationId
    ? `/api/exports?${new URLSearchParams({ type: "prices", locationId, serviceType })}`
    : undefined;

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <AdminCard
        icon={FlaskConicalIcon}
        title="Test catalog"
        description="Every test in the master catalog, active or not."
        className="transition-[box-shadow,border-color] hover:border-primary/25 hover:shadow-lift"
        bodyClassName="mt-auto"
      >
        <Button className={adminPrimaryButtonClass} nativeButton={false} render={<a href="/api/exports?type=tests" />}>
          <DownloadIcon /> Download
        </Button>
      </AdminCard>

      <AdminCard
        icon={ReceiptTextIcon}
        title="Price list"
        description="Current prices for one location and service type — the same columns the Excel import reads."
        className="transition-[box-shadow,border-color] hover:border-primary/25 hover:shadow-lift"
        bodyClassName="mt-auto flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <LocationSelector locations={locations} value={locationId} onChange={setLocationId} />
          <ServiceTypeSelector value={serviceType} onChange={setServiceType} />
        </div>
        <Button
          className={`${adminPrimaryButtonClass} w-fit`}
          disabled={!priceListHref}
          nativeButton={false}
          render={priceListHref ? <a href={priceListHref} /> : undefined}
        >
          <DownloadIcon /> Download
        </Button>
      </AdminCard>
    </div>
  );
}
