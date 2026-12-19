import { StyleSheet, View } from "react-native";
import { AppText, EmptyState, QueryView, Screen } from "@/components";
import { InvitationList } from "@/components/invitation-list";
import { useMyInvitations } from "@/hooks/use-invitations";
import { isDemoMode } from "@/lib/env";

/** Account → Lời mời: invitations addressed to this account's confirmed email. */
export default function Invitations() {
  const query = useMyInvitations();
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState
              title="Chưa có lời mời"
              description="Chủ nhà mời bằng email của bạn. Đăng nhập đúng email đó và đã xác nhận email để thấy lời mời ở đây."
            />
          ) : (
            <View style={styles.wrap}>
              <InvitationList items={items} />
              <AppText variant="caption" tone="muted">
                {isDemoMode
                  ? "Đây là lời mời mẫu — bản demo không lưu dữ liệu."
                  : "Chỉ hiện lời mời gửi tới email đã xác nhận của tài khoản này."}
              </AppText>
            </View>
          )
        }
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 12 } });
