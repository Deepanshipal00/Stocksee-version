
"use client";

import { useState } from "react";

import {
  OrganizationSwitcher,
  SignInButton,
  useAuth,
} from "@clerk/nextjs";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

export default function OnboardingPage() {
  const { isLoaded, isSignedIn } = useAuth();

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [complete, setComplete] = useState(false);

  async function completeOnboarding() {
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(
        "/api/onboarding/complete",
        {
          method: "POST",
          credentials: "same-origin",
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ?? "Onboarding failed"
        );
      }

      setComplete(true);
      setMessage("Your StockSee account is ready.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to complete onboarding"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center p-6">
      <Card className="w-full">
        <CardHeader>
          <CardTitle>Welcome to StockSee</CardTitle>
          <CardDescription>
            Complete your employee account setup.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {!isLoaded ? (
            <p>Checking authentication...</p>
          ) : !isSignedIn ? (
            <SignInButton mode="modal">
              <Button>Sign in to continue</Button>
            </SignInButton>
          ) : (
            <>
              {!complete && (
                <Button
                  disabled={loading}
                  onClick={() => void completeOnboarding()}
                >
                  {loading
                    ? "Verifying invitation..."
                    : "Complete my setup"}
                </Button>
              )}

              {message && (
                <p role="status" className="text-sm">
                  {message}
                </p>
              )}

              {complete && (
                <div className="space-y-3">
                  <p className="text-sm">
                    Select your manufacturer Organization
                    to activate it in this session.
                  </p>

                  <OrganizationSwitcher
                    hidePersonal
                    afterSelectOrganizationUrl="/dashboard"
                  />

                  <a
                    href="/dashboard"
                    className="block text-sm underline"
                  >
                    Continue to Dashboard
                  </a>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
