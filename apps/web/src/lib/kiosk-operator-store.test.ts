import { afterEach, describe, expect, it } from "vitest";
import { useKioskOperatorStore } from "./kiosk-operator-store";

afterEach(() => {
  useKioskOperatorStore.getState().clear();
});

describe("useKioskOperatorStore (DEC-02)", () => {
  const sampleOperator = {
    employeeId: "emp-1",
    linkedUserId: "u-reza",
    personnelCode: "1001",
    fullName: "رضا احمدی",
    jobTitle: "اپراتور CNC",
    departmentId: "dep-1",
    departmentName: "تولید",
    avatarAssetId: null,
  };

  it("returns token only for matching stationUserId and unexpired session", () => {
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-1",
      operatorToken: "op-jwt-1",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: sampleOperator,
    });

    expect(useKioskOperatorStore.getState().getValidToken("station-1")).toBe("op-jwt-1");
    expect(useKioskOperatorStore.getState().getValidOperator("station-1")?.fullName).toBe(
      "رضا احمدی",
    );

    // تغییر حساب ایستگاه روی تبلت مشترک توکن اپراتور قبلی را پاک می‌کند
    expect(useKioskOperatorStore.getState().getValidToken("station-2")).toBeNull();
    expect(useKioskOperatorStore.getState().operator).toBeNull();
  });

  it("auto-clears expired operator tokens", () => {
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-1",
      operatorToken: "op-jwt-expired",
      expiresAt: new Date(Date.now() - 1000).toISOString(),
      operator: sampleOperator,
    });

    expect(useKioskOperatorStore.getState().getValidToken("station-1")).toBeNull();
    expect(useKioskOperatorStore.getState().operatorToken).toBeNull();
  });
});
