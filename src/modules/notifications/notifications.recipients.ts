import type { Recipients } from "@softistx/notify";
import type { Locale } from "../../i18n/locale";

export interface NoticeAccount {
  name: string;
  email: string;
  locale?: Locale | undefined;
}

// What a delivery reads outside the notice itself.
export interface Directory {
  // Null once the organisation is gone.
  organisationName(organisationId: string): Promise<string | null>;
  isMember(organisationId: string, accountId: string): Promise<boolean>;
  accounts(ids: string[]): Promise<Map<string, NoticeAccount>>;
}

// Read at delivery time: a member who left, or an organisation that is gone,
// gets neither mail nor push.
export const contactsOf = (directory: Directory): Recipients => ({
  async contact({ iss, sub }) {
    const [organisation, member] = await Promise.all([
      directory.organisationName(iss),
      directory.isMember(iss, sub),
    ]);
    const account =
      organisation !== null && member
        ? (await directory.accounts([sub])).get(sub)
        : undefined;
    if (!account) return { locale: "en", canReceive: false };
    return {
      locale: account.locale ?? "en",
      email: account.email,
      canReceive: true,
    };
  },
});
