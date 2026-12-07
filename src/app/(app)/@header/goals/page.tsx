import { GoalDialog } from "@/features/goals/components/goal-form";
import { Button } from "@/components/ui/button";

export default function GoalsHeader() {
  return (
    <GoalDialog
      trigger={
        <Button variant="outline" size="sm">
          + Nova meta
        </Button>
      }
    />
  );
}
