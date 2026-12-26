import { useLiveKitClient } from "@/components/providers/LiveKitProvider";
import { toast } from "sonner";

interface AudioDevices {
  mics: MediaDeviceInfo[];
  speakers: MediaDeviceInfo[];
  selectedMic: MediaDeviceInfo | null;
  selectedSpeakerId: string;
  updateMic: (deviceId: string) => void;
  setSelectedSpeakerId: (deviceId: string) => void;
}

export function useAudioDevices(): AudioDevices {
  const client = useLiveKitClient();
  const devices = client?.devices ?? [];
  const mics = devices.filter((device) => device.kind === "audioinput");

  return {
    mics,
    speakers: devices.filter((device) => device.kind === "audiooutput"),
    selectedMic: mics.find((mic) => mic.deviceId === client?.activeMicId) ?? mics[0] ?? null,
    selectedSpeakerId: client?.activeSpeakerId ?? "",
    updateMic: (deviceId) => {
      // A device can disappear or lose permission between enumeration and selection.
      void client?.switchMicrophone(deviceId).catch(() => {
        toast.error("Could not switch microphones. Check your device and permissions.");
      });
    },
    setSelectedSpeakerId: (deviceId) => void client?.switchSpeaker(deviceId),
  };
}
