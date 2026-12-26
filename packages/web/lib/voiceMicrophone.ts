// Permission prompts cannot be aborted. Always release the probe, even after navigation.
export async function requestMicrophone(signal: AbortSignal): Promise<boolean> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return !signal.aborted;
  } catch (error) {
    if (signal.aborted) return false;
    throw error;
  }
}

export async function initializeMicrophone(
  signal: AbortSignal,
  setEnabled: (enabled: boolean) => Promise<void>,
  enabled: boolean,
) {
  try {
    await setEnabled(enabled);
  } catch (error) {
    if (!signal.aborted) throw new Error("Could not initialize the microphone", { cause: error });
  }
}
