import { GoalDialog } from "@/features/goals/components/goal-form";

export default function GoalsHeader() {
  return (
    <GoalDialog
      trigger={
        <button type="button" className="btn-secondary py-1.5">
          + Nova meta
        </button>
      }
    />
  );
}
