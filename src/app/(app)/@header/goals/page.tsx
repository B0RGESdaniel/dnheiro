import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GoalDialog } from "@/features/goals/components/goal-form";

export default function GoalsHeader() {
  return (
    <GoalDialog
      trigger={
        <Button variant="outline" size="icon-sm" aria-label="Nova meta">
          <Plus aria-hidden />
        </Button>
      }
    />
  );
}
