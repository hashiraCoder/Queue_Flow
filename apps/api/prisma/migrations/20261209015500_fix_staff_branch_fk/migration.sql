ALTER TABLE "staff_profiles" DROP CONSTRAINT "staff_profiles_organization_id_branch_id_fkey";

ALTER TABLE "staff_profiles"
  ADD CONSTRAINT "staff_profiles_organization_id_branch_id_fkey"
  FOREIGN KEY ("organization_id", "branch_id")
  REFERENCES "branches"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
