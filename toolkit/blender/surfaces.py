"""Reproducible PBR graphs. Use the original tangent map and a shared ORM
texture. Source colours are sRGB, every data channel is linear."""
directory=pathlib.Path(job['runtime'])/'materials'
images={}
def texture(tree,key,srgb,x,y):
    node=tree.nodes.new('ShaderNodeTexImage')
    if key not in images:
        im=bpy.data.images.load(str(directory/key),check_existing=True)
        im.colorspace_settings.name='sRGB' if srgb else 'Non-Color'
        im.pack();im.filepath_raw='//textures/'+key
        images[key]=im
    node.image=images[key];node.location=(x,y)
    return node.outputs['Color']
settings=bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output','ShaderNodeTree')
if not settings.interface.items_tree.get('Occlusion'):settings.interface.new_socket(name='Occlusion',in_out='INPUT',socket_type='NodeSocketFloat')
for name,props in cfg['surfaces'].items():
    key,scale,strength=props[:3]
    m=mats[name];tree=m.node_tree
    new=tree.nodes.new;link=tree.links.new
    bs=tree.nodes.get('Principled BSDF')
    tone=new('ShaderNodeMixRGB');tone.blend_type='MULTIPLY'
    tone.inputs[0].default_value=1.;tone.inputs[2].default_value=m.diffuse_color
    tone.location=(-280,430)
    link(texture(tree,key+'-Diffuse.jpg',True,-850,420),tone.inputs[1]);link(tone.outputs[0],bs.inputs['Base Color'])
    bridge=new('ShaderNodeNormalMap');bridge.location=(-300,-390)
    bridge.inputs[0].default_value=strength;bridge.uv_map='UVMap'
    link(texture(tree,key+'-nor_gl.jpg',False,-850,-410),bridge.inputs['Color']);link(bridge.outputs[0],bs.inputs['Normal'])
    split=new('ShaderNodeSeparateColor');split.mode='RGB';split.location=(-472,40)
    link(texture(tree,key+'-arm.jpg',False,-850,20),split.inputs[0])
    ao=new('ShaderNodeGroup');ao.node_tree=settings;ao.location=(-266,187)
    link(split.outputs[0],ao.inputs['Occlusion']);link(split.outputs[1],bs.inputs['Roughness']);link(split.outputs[2],bs.inputs['Metallic'])
    m['tileMetres']=scale
    m['surface']=key
    m['tint']=list(m.diffuse_color[:3])
