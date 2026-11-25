# Generate disposable local test WAVs using an explicitly supplied SoundFont and the system FluidSynth library.
# The caller is responsible for the source SoundFont's license; no sample assets are bundled by this script.
import ctypes as c, ctypes.util, struct, wave, pathlib, sys
if len(sys.argv) != 3: raise SystemExit("Usage: python3 scripts/generate-midi-sf2-fixture.py INPUT.sf2 OUTPUT_DIR")
lib=c.CDLL(ctypes.util.find_library('fluidsynth'))
def bind(name, restype, args):
 f=getattr(lib,name);f.restype=restype;f.argtypes=args;return f
ptr=c.c_void_p;I=c.c_int;F=c.c_float;P=c.POINTER(F)
settings=bind('new_fluid_settings',ptr,[])();bind('fluid_settings_setnum',I,[ptr,c.c_char_p,c.c_double])(settings,b'synth.sample-rate',22050)
synth=bind('new_fluid_synth',ptr,[ptr])(settings)
load=bind('fluid_synth_sfload',I,[ptr,c.c_char_p,I]);assert load(synth,str(pathlib.Path(sys.argv[1])).encode(),1)>=0
program=bind('fluid_synth_program_change',I,[ptr,I,I]);on=bind('fluid_synth_noteon',I,[ptr,I,I,I]);off=bind('fluid_synth_noteoff',I,[ptr,I,I]);silence=bind('fluid_synth_all_sounds_off',I,[ptr,I]);write=bind('fluid_synth_write_float',I,[ptr,I,P,I,I,P,I,I])
folder=pathlib.Path(sys.argv[2]);folder.mkdir(exist_ok=True)
for name,preset in [('piano',0),('glockenspiel',9),('marimba',12),('cello',42),('choir',52)]:
 silence(synth,0);program(synth,0,preset);on(synth,0,60,100);count=44100;left=(F*count)();right=(F*count)();assert write(synth,count,left,0,1,right,0,1)==0
 samples=[max(-32768,min(32767,round((left[i]+right[i])*16383))) for i in range(count)]
 with wave.open(str(folder/(name+'.wav')),'wb') as out:out.setnchannels(1);out.setsampwidth(2);out.setframerate(22050);out.writeframes(struct.pack('<%dh'%len(samples),*samples))
 print(name,'peak',max(abs(x) for x in samples))
bind('delete_fluid_synth',None,[ptr])(synth);bind('delete_fluid_settings',None,[ptr])(settings)
