"use client";

import { useRef, useState } from "react";
import Script from "next/script";

const apiKey = process.env.NEXT_PUBLIC_GOOGLE_API_KEY ?? "";
const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
const projectNumber = process.env.NEXT_PUBLIC_GOOGLE_PROJECT_NUMBER ?? "";
const configured = !!apiKey && !!clientId && !!projectNumber;

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const GOOGLE_SHEET_MIME = "application/vnd.google-apps.spreadsheet";

type PickerDocument = { id: string; name: string; mimeType: string };
type PickerResponse = { action: string; docs?: PickerDocument[] };
type TokenResponse = { access_token?: string; error?: string; error_description?: string };

type PickerView = { setMimeTypes(mimeTypes: string): PickerView };
type Picker = { setVisible(visible: boolean): void };
type PickerBuilder = {
  setAppId(appId: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setOrigin(origin: string): PickerBuilder;
  addView(view: PickerView): PickerBuilder;
  setCallback(callback: (response: PickerResponse) => void): PickerBuilder;
  build(): Picker;
};

type GooglePicker = {
  Action: { PICKED: string; CANCEL: string };
  ViewId: { DOCS: string };
  DocsView: new (viewId: string) => PickerView;
  PickerBuilder: new () => PickerBuilder;
};

type GoogleIdentity = {
  oauth2: {
    initTokenClient(options: {
      client_id: string;
      scope: string;
      callback: (response: TokenResponse) => void;
      error_callback: (error: { message?: string }) => void;
    }): { requestAccessToken(options: { prompt: string }): void };
  };
};

declare global {
  interface Window {
    gapi?: {
      load(
        name: string,
        options: { callback: () => void; onerror: () => void },
      ): void;
    };
    google?: {
      picker?: GooglePicker;
      accounts?: GoogleIdentity;
    };
  }
}

export function GoogleDrivePicker({
  disabled,
  onFileSelected,
  onBusyChange,
}: {
  disabled: boolean;
  onFileSelected: (file: File) => Promise<void>;
  onBusyChange: (busy: boolean) => void;
}) {
  const [pickerReady, setPickerReady] = useState(false);
  const [identityReady, setIdentityReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasGrantedAccess = useRef(false);

  function loadPicker() {
    if (!window.gapi) {
      setError("Google Drive gagal dimuat. Muat ulang halaman lalu coba lagi.");
      return;
    }
    window.gapi.load("picker", {
      callback: () => setPickerReady(true),
      onerror: () => setError("Google Picker gagal dimuat. Muat ulang halaman lalu coba lagi."),
    });
  }

  function loadIdentity() {
    if (window.google?.accounts?.oauth2) setIdentityReady(true);
    else setError("Login Google gagal dimuat. Muat ulang halaman lalu coba lagi.");
  }

  function requestAccessToken() {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) throw new Error("Login Google belum siap. Muat ulang halaman lalu coba lagi.");

    return new Promise<string>((resolve, reject) => {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/drive.file",
        callback: (response) => {
          if (response.access_token) {
            hasGrantedAccess.current = true;
            resolve(response.access_token);
          } else {
            hasGrantedAccess.current = false;
            reject(new Error(response.error_description ?? response.error ?? "Akses Google Drive ditolak."));
          }
        },
        error_callback: (response) => {
          hasGrantedAccess.current = false;
          reject(new Error(response.message ?? "Login Google gagal."));
        },
      });
      tokenClient.requestAccessToken({ prompt: hasGrantedAccess.current ? "" : "consent" });
    });
  }

  function selectDriveFile(token: string) {
    const pickerApi = window.google?.picker;
    if (!pickerApi) throw new Error("Google Picker belum siap. Muat ulang halaman lalu coba lagi.");

    const view = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
      .setMimeTypes(`${XLSX_MIME},${GOOGLE_SHEET_MIME}`);

    return new Promise<PickerDocument | null>((resolve, reject) => {
      const picker = new pickerApi.PickerBuilder()
        .setAppId(projectNumber)
        .setDeveloperKey(apiKey)
        .setOAuthToken(token)
        .setOrigin(window.location.origin)
        .addView(view)
        .setCallback((response) => {
          if (response.action === pickerApi.Action.CANCEL) resolve(null);
          if (response.action === pickerApi.Action.PICKED) {
            const document = response.docs?.[0];
            if (document) resolve(document);
            else reject(new Error("Google Drive tidak mengembalikan file yang dipilih."));
          }
        })
        .build();
      picker.setVisible(true);
    });
  }

  async function downloadFile(document: PickerDocument, token: string) {
    const isGoogleSheet = document.mimeType === GOOGLE_SHEET_MIME;
    const endpoint = isGoogleSheet
      ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(document.id)}/export?mimeType=${encodeURIComponent(XLSX_MIME)}`
      : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(document.id)}?alt=media`;
    const response = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      throw new Error(body?.error?.message ?? `File gagal diambil dari Drive (HTTP ${response.status}).`);
    }

    const filename = document.name.toLowerCase().endsWith(".xlsx")
      ? document.name
      : `${document.name}.xlsx`;
    return new File([await response.blob()], filename, { type: XLSX_MIME });
  }

  async function chooseFromDrive() {
    if (disabled || loading || !pickerReady || !identityReady) return;
    setLoading(true);
    onBusyChange(true);
    setError(null);
    try {
      const token = await requestAccessToken();
      const document = await selectDriveFile(token);
      if (!document) return;
      await onFileSelected(await downloadFile(document, token));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Tidak dapat mengimpor file dari Google Drive.");
    } finally {
      setLoading(false);
      onBusyChange(false);
    }
  }

  if (!configured) {
    return (
      <p className="text-xs text-muted mt-3">
        Google Drive belum dikonfigurasi. Admin perlu menambahkan konfigurasi Google Drive.
      </p>
    );
  }

  return (
    <>
      <Script
        src="https://apis.google.com/js/api.js"
        onReady={loadPicker}
        onError={() => setError("Google Picker gagal dimuat. Muat ulang halaman lalu coba lagi.")}
      />
      <Script
        src="https://accounts.google.com/gsi/client"
        onReady={loadIdentity}
        onError={() => setError("Login Google gagal dimuat. Muat ulang halaman lalu coba lagi.")}
      />
      <div className="mt-3">
        <button
          type="button"
          disabled={disabled || loading || !pickerReady || !identityReady}
          onClick={chooseFromDrive}
          className="rounded-full border border-line px-4 py-2 text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:border-signal"
        >
          {loading
            ? "Mengambil file dari Drive…"
            : pickerReady && identityReady
              ? "Pilih file dari Google Drive"
              : "Memuat Google Drive…"}
        </button>
        {error ? <p className="text-xs text-danger mt-2">{error}</p> : null}
      </div>
    </>
  );
}
