import { useNavigate } from "react-router"

import { BrandMark } from "@/components/common/brand-mark"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

function CompleteRoute() {
  const navigate = useNavigate()

  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-xl flex-col gap-6">
        <div className="flex items-center gap-2 font-medium">
          <BrandMark size={28} />
          Codasaurus
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl leading-snug font-medium">
            You're ready for your first review
          </h1>
          <p className="text-sm text-muted-foreground">
            Onboarding is done. The GitHub App now watches the repositories you
            granted.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Next steps</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex list-disc flex-col gap-2 pl-5 text-sm text-muted-foreground">
              <li>Open a pull request in one of your repositories.</li>
              <li>Codasaurus posts a review on the pull request.</li>
              <li>Triage the findings from the dashboard.</li>
            </ul>
          </CardContent>
        </Card>

        <Button onClick={() => navigate("/app/dashboard")}>Go to dashboard</Button>
      </div>
    </div>
  )
}

export default CompleteRoute
