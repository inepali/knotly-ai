// e2e/support/pages/SignInPage.ts — /signin (one form for couples, vendors and admins).
import type { Page } from "@playwright/test";
import { expect } from "../test";

export class SignInPage {
  constructor(private readonly page: Page) {}

  readonly heading = () => this.page.getByText("Sign in to Knotly");
  readonly email = () => this.page.getByPlaceholder("you@example.com");
  readonly password = () => this.page.getByPlaceholder("Password", { exact: true });
  readonly submit = () => this.page.getByRole("button", { name: "Sign in", exact: true });

  async goto(next?: string) {
    await this.page.goto(next ? `/signin?next=${encodeURIComponent(next)}` : "/signin");
    await expect(this.heading()).toBeVisible();
  }

  async signIn(email: string, password: string) {
    await this.email().fill(email);
    await this.password().fill(password);
    await this.submit().click();
  }
}
