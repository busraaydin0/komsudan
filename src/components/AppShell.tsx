"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountScreen } from "@/components/AccountScreen";
import { AppNotice } from "@/components/AppNotice";
import { NoticeCenter } from "@/components/NoticeCenter";
import { OfflineBanner } from "@/components/OfflineBanner";
import { CustomerApp } from "@/components/CustomerApp";
import { LoginGate } from "@/components/LoginGate";
import { OnboardingFlow } from "@/components/OnboardingFlow";
import { PermissionPrompt } from "@/components/PermissionPrompt";
import { MessagesScreen } from "@/components/MessagesScreen";
import { AdminDesk } from "@/components/AdminDesk";
import { ProviderDesk } from "@/components/ProviderDesk";
import { TabBar, type AppTab } from "@/components/TabBar";
import { tabForNotice } from "@/lib/noticeTab";
import { useSession } from "@/lib/api";
import { enablePhonePush } from "@/lib/push/client";
import { permissionAsked } from "@/lib/permissions";
import { backStack } from "@/lib/backStack";
import { rememberAppUrl } from "@/lib/appReturn";
import { useBaseBackClose } from "@/lib/useBackClose";
import type { PreferredIntent } from "@/lib/types";

function isStaffRole(role: string | null | undefined) {
  return role === "service_admin" || role === "admin";
}

function readTab(intent?: PreferredIntent | null, staff = false): AppTab {
  if (staff) {
    if (typeof window === "undefined") return "yonetim";
    const q = new URLSearchParams(window.location.search).get("tab");
    return q === "hesap" ? "hesap" : "yonetim";
  }
  if (typeof window === "undefined") return "harita";
  const q = new URLSearchParams(window.location.search).get("tab");
  if (q === "masa") return "hizmet";
  // `yonetim` yalnız staff içindir; diğer hesaplar haritaya düşer.
  if (q === "siparis" || q === "hizmet" || q === "harita" || q === "hesap" || q === "mesaj") {
    return q;
  }
  return intent === "offer" ? "hizmet" : "harita";
}

export function AppShell() {
  const [tab, setTab] = useState<AppTab | null>(null);
  const [homeTick, setHomeTick] = useState(0);
  const [permTick, setPermTick] = useState(0);
  const [permReady, setPermReady] = useState(false);
  const [editDiscovery, setEditDiscovery] = useState(false);
  const [discoveryDone, setDiscoveryDone] = useState(false);
  const [chatOrderId, setChatOrderId] = useState<string | null>(null);
  const [focusOrder, setFocusOrder] = useState<{ id: string; tick: number } | null>(null);
  const [offerPreset, setOfferPreset] = useState(false);
  const { account, ready, reload } = useSession();
  const router = useRouter();

  useEffect(() => {
    const staff = isStaffRole(account?.role);
    setTab((prev) => {
      const next = prev ?? readTab(account?.preferredIntent, staff);
      if (staff && next !== "yonetim" && next !== "hesap") return "yonetim";
      return next;
    });
    if (account && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").then(() => enablePhonePush()).catch(() => false);
    }
  }, [account, account?.preferredIntent, account?.role]);

  useEffect(() => {
    if (!account?.identityVerified || !account.passkeyEnabled) {
      setDiscoveryDone(false);
    } else if (account.onboardingCompletedAt) {
      setDiscoveryDone(true);
    }
  }, [account?.identityVerified, account?.passkeyEnabled, account?.onboardingCompletedAt]);

  useEffect(() => {
    setPermReady(true);
  }, []);

  // Yardım / KVKK sayfasından "Uygulamaya dön" kalınan sekmeye gelsin.
  useEffect(() => {
    if (tab) rememberAppUrl(tab === "harita" ? "/" : `/?tab=${tab}`);
  }, [tab]);

  function go(next: AppTab) {
    const staff = isStaffRole(account?.role);
    const dest = staff && next !== "hesap" ? "yonetim" : next;
    if (dest !== "mesaj") setChatOrderId(null);
    // Haritaya başka sekmeden dönüş açık checkout'u korur (bakiye yükle → geri); yalnız ikinci dokunuş sıfırlar.
    if (dest === "harita" && tab === "harita") setHomeTick((n) => n + 1);
    setTab(dest);
    const url = dest === "harita" ? "/" : `/?tab=${dest}`;
    backStack().replaceUrl(url);
  }

  // Ana sekme dışındayken telefonun geri tuşu ana sekmeye döner (uygulamadan çıkmaz).
  const staffNow = isStaffRole(account?.role);
  const homeTab: AppTab = staffNow ? "yonetim" : "harita";
  const inApp =
    ready &&
    Boolean(account?.identityVerified && account?.passkeyEnabled) &&
    (staffNow || (discoveryDone && !editDiscovery));
  useBaseBackClose(inApp && tab !== null && tab !== homeTab, () => go(homeTab));

  function openNotice(n: { type: string; orderId?: string | null }) {
    if (n.type.startsWith("support_")) {
      router.push("/yardim#taleplerim");
      return;
    }
    if (isStaffRole(account?.role)) {
      go("yonetim");
      return;
    }
    const dest = tabForNotice(n.type);
    go(dest);
    // go() sohbeti sıfırlar; bildirimin siparişi ondan sonra açılır (03-Y12).
    if (dest === "mesaj" && n.orderId) setChatOrderId(n.orderId);
    if (dest === "siparis" && n.orderId) {
      const id = n.orderId;
      setFocusOrder((prev) => ({ id, tick: (prev?.tick ?? 0) + 1 }));
    }
  }

  if (!ready || !permReady) {
    return <div className="h-dvh bg-[var(--paper)]" />;
  }

  if (!permissionAsked()) {
    return (
      <div className="flex h-dvh flex-col bg-[var(--paper)] px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center">
          <PermissionPrompt key={permTick} variant="card" onDone={() => setPermTick((n) => n + 1)} />
        </div>
      </div>
    );
  }

  const locked = !account || !account.identityVerified || !account.passkeyEnabled;
  if (locked) {
    return <LoginGate account={account} onReady={reload} />;
  }

  const isStaff = isStaffRole(account.role);
  if ((!discoveryDone || editDiscovery) && !isStaff) {
    return (
      <OnboardingFlow
        account={account}
        presetOffer={offerPreset}
        onCancel={
          discoveryDone
            ? () => {
                setEditDiscovery(false);
                setOfferPreset(false);
              }
            : undefined
        }
        onDone={async (intent, offerAdded) => {
          setEditDiscovery(false);
          setOfferPreset(false);
          setDiscoveryDone(true);
          await reload();
          const next = intent === "offer" || offerAdded ? "hizmet" : "harita";
          setTab(next);
          backStack().replaceUrl(next === "harita" ? "/" : `/?tab=${next}`);
        }}
      />
    );
  }

  if (!tab) {
    return <div className="h-dvh bg-[var(--paper)]" />;
  }

  const staff = isStaffRole(account.role);
  const hideMap = staff || tab === "hizmet" || tab === "hesap" || tab === "mesaj" || tab === "yonetim";

  return (
    <div className="relative h-dvh overflow-hidden bg-[var(--paper)]">
      <OfflineBanner onOnline={() => void reload()} />
      <NoticeCenter onOpen={openNotice} column={tab !== "harita"} />
      <AppNotice onOpen={openNotice} />
      {!staff && (
        <div
          className={hideMap ? "absolute inset-0 hidden" : "h-full"}
          aria-hidden={hideMap}
          inert={hideMap ? true : undefined}
        >
          <CustomerApp
            pane={tab === "siparis" ? "orders" : "map"}
            mapActive={tab === "harita"}
            homeTick={homeTick}
            meAvatar={account.avatarUrl}
            viewerId={account.id}
            homeLat={account.homeLat}
            homeLng={account.homeLng}
            onOpenOrders={() => go("siparis")}
            onPlacedOrder={() => go("siparis")}
            onBackToMap={() => go("harita")}
            focusOrderId={focusOrder?.id ?? null}
            onOpenWallet={() => go("hesap")}
            focusTick={focusOrder?.tick ?? 0}
            onEditDiscovery={() => setEditDiscovery(true)}
            onOpenMessages={(orderId) => {
              setChatOrderId(orderId);
              go("mesaj");
            }}
          />
        </div>
      )}
      {tab === "mesaj" && !staff && (
        <div className="absolute inset-0 z-10 overflow-y-auto">
          <MessagesScreen
            openOrderId={chatOrderId}
            onOpenThread={setChatOrderId}
          />
        </div>
      )}
      {tab === "hizmet" && !staff && (
        <div className="absolute inset-0 z-10 overflow-y-auto">
          <ProviderDesk
            onEditDiscovery={() => setEditDiscovery(true)}
            onStartOffering={() => {
              setOfferPreset(true);
              setEditDiscovery(true);
            }}
            onOpenMessages={(orderId) => {
              setChatOrderId(orderId);
              go("mesaj");
            }}
          />
        </div>
      )}
      {tab === "yonetim" && staff && (
        <div className="absolute inset-0 z-10 overflow-y-auto">
          <AdminDesk superAdmin={Boolean(account?.superAdmin)} />
        </div>
      )}
      {tab === "hesap" && (
        <div className="absolute inset-0 z-10 overflow-y-auto">
          <AccountScreen
            account={account}
            onLogout={() => void reload()}
            onRefresh={reload}
            onOpenMap={() => go("harita")}
            onEditDiscovery={() => setEditDiscovery(true)}
          />
        </div>
      )}
      <TabBar
        tab={tab}
        showAdmin={staff}
        onTab={(t) => {
          if (t === "mesaj") setChatOrderId(null);
          go(t);
        }}
      />
    </div>
  );
}
