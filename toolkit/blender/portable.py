"""Remove UI state and stale absolute paths from generated sources before saving.
An independently decoded byte scan and a second Blender process are still required.
"""
import bpy,hashlib,json,sys
from pathlib import Path

def paths():
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type!='FILE_BROWSER' or not space.params:continue
                params=space.params
                # RNA fixed-size arrays can retain bytes beyond a C string terminator.
                params.directory=b'.'*1023
                params.directory=b'//'
                params.filename='.'*255
                params.filename=''
    for im in bpy.data.images:
        if not im.packed_file:continue
        name=im.filepath.replace('\\','/')
        if not name.startswith('//') or '..' in name.split('/'):name='//textures/'+Path(name).name
        im.filepath_raw='.'*1023
        im.filepath_raw=name
        for part in im.packed_files:
            if not part.is_property_readonly('filepath'):
                part.filepath='.'*1023
                part.filepath=name
    for scene in bpy.data.scenes:
        scene.render.filepath='.'*1023
        scene.render.filepath='//frames/'
    bpy.context.preferences.filepaths.file_preview_type='NONE'
    bpy.context.preferences.filepaths.save_version=0

def save(filepath,compressed=False):
    paths()
    result=bpy.ops.wm.save_as_mainfile(filepath=str(filepath),copy=True,compress=compressed,relative_remap=False)
    assert 'FINISHED' in result

def scan():
    job=json.loads(Path(sys.argv[-1]).read_text(encoding='utf8'))
    records=[]
    for source in job['files']:
        bpy.ops.wm.open_mainfile(filepath=source,load_ui=False,use_scripts=False)
        s=bpy.context.scene
        assert not bpy.data.texts and not bpy.data.libraries and not bpy.data.sounds and not bpy.data.movieclips
        assert not list(bpy.utils.blend_paths(absolute=False,packed=False))
        assets=[]
        for im in bpy.data.images:
            if im.name in ('Render Result','Viewer Node'):continue
            assert im.source!='FILE' or (im.packed_file and im.filepath.startswith('//'))
            if im.packed_file:
                assert im.packed_file.size>0 and len(im.packed_file.data)==im.packed_file.size
                assets.append(dict(name=im.name,path=im.filepath,bytes=im.packed_file.size,sha256=hashlib.sha256(im.packed_file.data).hexdigest()))
        # No scripts or external library dependencies are allowed in this adapter.
        assert len(s.objects)>0 and not any(o.animation_data and o.animation_data.drivers for o in s.objects)
        records.append(dict(name=Path(source).name,objects=len(s.objects),scene=s.name,images=assets,external=0,scripts=0))
    Path(job['output'],'inspection.json').write_text(json.dumps(records,indent=2),encoding='utf8')

if __name__=='__main__':scan()
