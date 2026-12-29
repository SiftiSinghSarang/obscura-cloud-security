import path from "node:path";
import { expect, test } from "@playwright/test";

const SHOT_DIR = path.resolve(process.cwd(), "../docs/screenshots");

test.describe("OBSCURA End-to-End Functional, Responsive & Screenshot Suite", () => {
  test("verifies all 21 routes with zero console/HTTP errors and captures 17 high-res screenshots", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const httpErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 400 && !res.url().includes("favicon")) {
        httpErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Overview Dashboard
    await page.goto("/");
    await expect(page.getByText("Security Overview")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOT_DIR, "01-overview-dashboard.png") });

    // 2. Cloud Inventory
    await page.goto("/inventory");
    await expect(page.getByRole("heading", { name: "Cloud Inventory" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOT_DIR, "02-cloud-inventory.png") });

    // 3. Interactive Infrastructure Map
    await page.goto("/infrastructure-map");
    await expect(page.getByRole("heading", { name: "Infrastructure Map" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOT_DIR, "03-infrastructure-map.png") });

    // 4. Security Findings
    await page.goto("/findings");
    await expect(page.getByRole("heading", { name: "Security Findings" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOT_DIR, "04-security-findings.png") });

    // 5. IAM Dashboard & 6. Zero Trust Simulator
    await page.goto("/identity-access");
    await expect(page.getByRole("heading", { name: "Identity & Access" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOT_DIR, "05-iam-dashboard.png") });

    await page.getByRole("tab", { name: /zero-trust policy simulator/i }).click();
    await page.getByRole("button", { name: /evaluate access decision/i }).click();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOT_DIR, "06-zero-trust-simulator.png") });

    // 7. Risk Simulation Comparison & 8. Budget Optimization
    await page.goto("/risk-simulator");
    await expect(page.getByRole("heading", { name: "Risk Simulator" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /balanced security/i }).click();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOT_DIR, "07-risk-simulation-comparison.png") });

    await page.getByRole("tab", { name: /budget optimizer/i }).click();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOT_DIR, "08-budget-optimization.png") });

    // 9. Compliance Dashboard
    await page.goto("/compliance");
    await expect(page.getByRole("heading", { name: "Compliance" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOT_DIR, "09-compliance-dashboard.png") });

    // 10. Privacy Lab
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { name: "Privacy & Data Protection" })).toBeVisible();
    await page.getByRole("tab", { name: /interactive privacy lab/i }).click();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOT_DIR, "10-privacy-lab.png") });

    // 11. Research Lab & 12. Experimental Comparison Charts
    await page.goto("/research-lab");
    await expect(page.getByRole("heading", { name: "Research Lab" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOT_DIR, "11-research-lab.png") });

    // Ensure at least one completed run exists then capture Comparative Charts
    const chartsTab = page.getByRole("tab", { name: /comparative charts/i });
    await chartsTab.click();
    const emptyStateVisible = await page.getByText(/no completed experiment charts yet/i).isVisible();
    if (emptyStateVisible) {
      await page.getByRole("tab", { name: /experiment runner/i }).click();
      await page.getByRole("button", { name: /run experiment/i }).click();
      await expect(page.getByText(/completed 150 paired trials/i)).toBeVisible({ timeout: 25_000 });
      await chartsTab.click();
    }
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOT_DIR, "12-experimental-comparison-charts.png") });

    // 13. Reports & Generated PDF Preview
    await page.goto("/reports");
    await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOT_DIR, "13-reports-pdf-preview.png") });

    // Smoke-check remaining operational modules (Analytics, Remediation, Activity Logs, Settings)
    for (const [route, heading] of [
      ["/analytics", "Security Analytics"],
      ["/remediation", "Remediation Centre"],
      ["/activity-logs", "Activity Logs"],
      ["/settings", "Settings"],
      ["/resilience/resources", "Resource Management"],
      ["/resilience/backups", "Backup Management"],
      ["/resilience/recovery-planning", "Recovery Planning"],
    ] as const) {
      await page.goto(route);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await page.waitForLoadState("networkidle");
    }

    // 14. Resilience Overview
    await page.goto("/resilience/overview");
    await expect(page.getByRole("heading", { name: "Resilience Overview" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOT_DIR, "14-resilience-overview.png") });

    // 15. Disaster Recovery Simulator
    await page.goto("/resilience/dr-simulator");
    await expect(page.getByRole("heading", { name: "Disaster Recovery Simulator" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOT_DIR, "15-dr-simulator.png") });

    // 16. Business Impact Analysis
    await page.goto("/resilience/business-impact");
    await expect(page.getByRole("heading", { name: "Business Impact Analysis" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOT_DIR, "16-business-impact-analysis.png") });

    // 17. Executive Resilience Dashboard
    await page.goto("/resilience/executive");
    await expect(page.getByRole("heading", { name: "Executive Resilience" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOT_DIR, "17-executive-resilience.png") });

    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
    expect(httpErrors, `HTTP errors: ${httpErrors.join("; ")}`).toEqual([]);
  });

  test("verifies responsive layouts across 6 viewports (1920px down to 375px) and keyboard focus", async ({
    page,
  }) => {
    const viewports = [
      { name: "desktop-1920", width: 1920, height: 1080 },
      { name: "laptop-1440", width: 1440, height: 900 },
      { name: "tablet-landscape-1024", width: 1024, height: 768 },
      { name: "tablet-portrait-768", width: 768, height: 1024 },
      { name: "mobile-390", width: 390, height: 844 },
      { name: "mobile-375", width: 375, height: 812 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/");
      await page.waitForLoadState("networkidle");

      // Confirm zero unwanted horizontal page overflow at every breakpoint
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflowPx, `Horizontal overflow at ${vp.name}: ${overflowPx}px`).toBeLessThanOrEqual(2);

      // Keyboard navigation check on desktop
      if (vp.width === 1440) {
        await page.keyboard.press("Tab");
        const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
        expect(["A", "BUTTON", "INPUT"]).toContain(activeTag);
      }
    }
  });
});
