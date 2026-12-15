import { HeaderActions } from "@/components/header-actions";
import { NewAccountMenu } from "@/features/accounts/components/new-menu";

export default function AccountsHeader() {
  return (
    <HeaderActions>
      <NewAccountMenu />
    </HeaderActions>
  );
}
