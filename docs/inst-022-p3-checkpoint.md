# INST-022-P3 implementation checkpoint

Starting point: P2 USBTMC discovery, protected identification and read-only AFG3102 inspection are present; all changes remain uncommitted. No physical generator is available or may be energized. Physical write operations are not enabled. P3 work is in progress; this checkpoint must not be interpreted as acceptance.

Current direction: implement a stateful byte-stream simulator and model-specific adapter, then use independently protected, device- and proposal-bound operations before exposing physical writes. Shared edit memory requires checking both outputs before upload; losing communications does not prove shutdown. See `inst-022-p2-tektronix-afg3102.md` for the manufacturer references and baseline tests.

Implemented in this session so far: a stateful byte-stream AFG3102 simulator and a typed adapter that operate on the same IEEE block bytes. The simulator tracks shared edit memory, independent channel states, disconnection, replacement and injected faults. Adapter component tests pass upload/readback, settings readback, CH1/CH2 enable/disable, changed data, shared-memory interlocks, denial and disconnection. This adapter is not wired to physical devices or the GUI; it does not yet constitute the protected output service or physical readiness. Simulator restrictions are conservative assumptions rather than physical verification.
