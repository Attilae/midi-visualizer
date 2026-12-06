import type { SceneManifest } from './schema';
import { PATTERN_CARD, PATTERN_FOV, patternBlock, patternSpace, patternTilt, type GridTile } from '../src/pattern-grid';

type PatternPayload = { scene: SceneManifest; tiles: GridTile[] } & Record<string, unknown>;
/**
 * Fixed importer used both by the MCP bridge and the downloadable Python file.
 * Cards are solid, lit slabs on a tilted grid, motifs are solid blocks at seeded depths, and a
 * perspective camera with the browser preview's field of view moves through the space.
 */
export function blenderPatternScript(input: PatternPayload, stateUrl = '') {
  const { scene, tiles } = input;
  const space = {
    tilt: patternTilt(scene),
    blocks: patternSpace(scene).blocks ? tiles.map((tile) => patternBlock(tile, scene.seed)) : null,
  };
  const payload = { ...input, space };
  return `import bpy, json, base64, tempfile, os, urllib.request, math
from mathutils import Matrix, Vector

def visual_pattern_import(data, state_url):
    scene = bpy.data.scenes.new('Visual Pattern Grid')
    if bpy.context.window:
        bpy.context.window.scene = scene
    source = data['scene']
    scene.render.resolution_x = source['width']
    scene.render.resolution_y = source['height']
    scene.render.resolution_percentage = 100
    scene.render.fps = 30
    scene.world = bpy.data.worlds.new('Pattern World')
    scene.world.color = (0.035, 0.035, 0.035)
    aspect = source['width'] / source['height']
    def image_from_url(url, name):
        raw = base64.b64decode(url.split(',', 1)[1])
        path = os.path.join(tempfile.mkdtemp(prefix='visual-pattern-'), name + '.png')
        with open(path, 'wb') as f:
            f.write(raw)
        image = bpy.data.images.load(path)
        image.pack()
        return image
    photo = image_from_url(source['image'], 'source')
    atlas = image_from_url(data['atlas'], 'motifs')
    def principled(name):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Roughness'].default_value = 0.55
        return mat, bsdf
    def material(image, name):
        # Lit by the sun so cards shade and shadow each other; a little emission keeps the photo readable.
        mat, bsdf = principled(name)
        tex = mat.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = image
        mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        emission = bsdf.inputs.get('Emission Color') or bsdf.inputs.get('Emission')
        mat.node_tree.links.new(tex.outputs['Color'], emission)
        bsdf.inputs['Emission Strength'].default_value = 0.45
        return mat
    photo_mat = material(photo, 'Photograph')
    motif_mat = material(atlas, 'Pattern motifs')
    body_mat, body_bsdf = principled('Card body')
    body_bsdf.inputs['Base Color'].default_value = (0.03, 0.035, 0.035, 1)
    block_mat, block_bsdf = principled('Block sides')
    block_bsdf.inputs['Base Color'].default_value = (0.58, 0.61, 0.5, 1)
    # The whole grid is tilted in the world; card poses are local to this root.
    root = bpy.data.objects.new('Pattern Grid', None)
    scene.collection.objects.link(root)
    root.rotation_euler = data['space']['tilt']
    blocks = data['space'].get('blocks')
    block_meshes = {}
    def block_mesh(m):
        # Unit cube, back face on z = 0; the front face shows motif m from the atlas.
        if m not in block_meshes:
            verts = [(-.5,-.5,0),(.5,-.5,0),(.5,.5,0),(-.5,.5,0),(-.5,-.5,1),(.5,-.5,1),(.5,.5,1),(-.5,.5,1)]
            faces = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
            mesh = bpy.data.meshes.new('Motif block %d' % m)
            mesh.from_pydata(verts, [], faces)
            mesh.materials.append(block_mat); mesh.materials.append(motif_mat)
            layer = mesh.uv_layers.new()
            a, b = (m+0.005)/7, (m+0.995)/7
            front = {4:(a,0),5:(b,0),6:(b,1),7:(a,1)}
            for poly in mesh.polygons:
                poly.material_index = 1 if poly.index == 1 else 0
                for li in poly.loop_indices:
                    layer.data[li].uv = front.get(mesh.loops[li].vertex_index, (a,0)) if poly.index == 1 else (a+0.001,0.001)
            block_meshes[m] = mesh
        return block_meshes[m]
    cards = []
    gap = 1 - source.get('pattern', {}).get('gap', 0.035)
    thickness, motif_lift = ${PATTERN_CARD.thickness}, ${PATTERN_CARD.motifLift}
    body_mesh = None
    def body(name, w, h, parent):
        nonlocal body_mesh
        if body_mesh is None:
            x, y, t = w/2, h/2, thickness
            verts = [(-x,-y,-t),(x,-y,-t),(x,y,-t),(-x,y,-t),(-x,-y,0),(x,-y,0),(x,y,0),(-x,y,0)]
            faces = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
            body_mesh = bpy.data.meshes.new('Card body')
            body_mesh.from_pydata(verts, [], faces)
            body_mesh.materials.append(body_mat)
        obj = bpy.data.objects.new(name, body_mesh)
        scene.collection.objects.link(obj)
        obj.parent = parent
    def plane(name, w, h, uv, mat, parent, z=0):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)], [], [(0,1,2,3)])
        mesh.uv_layers.new()
        for loop in mesh.loops:
            mesh.uv_layers.active.data[loop.index].uv = uv[loop.vertex_index]
        obj = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(obj)
        obj.parent = parent; obj.location.z = z
        mesh.materials.append(mat)
        return obj
    for tile in data['tiles']:
        parent = bpy.data.objects.new(tile['id'], None)
        scene.collection.objects.link(parent)
        parent.parent = root
        parent['zone'] = tile['owner']
        x,y,w,h = tile['x'],tile['y'],tile['w'],tile['h']
        uv = [(x-w/2,1-y-h/2),(x+w/2,1-y-h/2),(x+w/2,1-y+h/2),(x-w/2,1-y+h/2)]
        body(tile['id']+' body', w*aspect*2*gap, h*2*gap, parent)
        plane(tile['id']+' photo', w*aspect*2*gap, h*2*gap, uv, photo_mat, parent, 0.001)
        motif = None
        if tile['motif'] >= 0 and blocks:
            spec = blocks[len(cards)]
            side = min(w*aspect*2*gap, h*2*gap) * spec['size']
            obj = bpy.data.objects.new(tile['id']+' block', block_mesh(tile['motif']))
            scene.collection.objects.link(obj)
            obj.parent = parent; obj.location.z = spec['lift']
            motif = (obj, (side, side, spec['depth']))
        elif tile['motif'] >= 0:
            a,b = (tile['motif']+0.005)/7,(tile['motif']+0.995)/7
            motif = (plane(tile['id']+' motif', w*aspect*2*gap,h*2*gap,[(a,0),(b,0),(b,1),(a,1)],motif_mat,parent,motif_lift), (1,1,1))
        cards.append((parent,motif))
    camera_data = bpy.data.cameras.new('Pattern Camera')
    camera = bpy.data.objects.new('Pattern Camera', camera_data)
    scene.collection.objects.link(camera)
    camera_data.type = 'PERSP'
    camera_data.sensor_fit = 'VERTICAL'
    camera_data.angle = math.radians(${PATTERN_FOV})
    camera_data.clip_start = 0.05
    camera_data.clip_end = 100
    scene.camera = camera
    def aim(pose, frame=None):
        if not pose or len(pose) != 6: return
        camera.location = pose[0:3]
        # Look at the target with +Y as up, as three.js lookAt does (to_track_quat would use world Z).
        back = (Vector(pose[0:3]) - Vector(pose[3:6])).normalized()
        side = Vector((0, 1, 0)).cross(back).normalized()
        camera.rotation_euler = Matrix((side, back.cross(side), back)).transposed().to_euler()
        if frame is not None:
            for path in ('location','rotation_euler'): camera.keyframe_insert(data_path=path,frame=frame)
    sun_data = bpy.data.lights.new('Pattern Sun', 'SUN')
    sun_data.energy = 2.5
    sun_data.angle = math.radians(4)
    sun = bpy.data.objects.new('Pattern Sun', sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (Vector((-2, 3, 4))).to_track_quat('Z', 'Y').to_euler()
    def apply(poses, frame=None):
        if len(poses) != len(cards): return
        for (obj,motif),p in zip(cards,poses):
            obj.location = p[0:3]; obj.rotation_euler = p[3:6]; obj.scale = (p[6],)*3
            if motif:
                m, base = motif
                m.scale = (base[0]*p[7], base[1]*p[7], base[2])
            if frame is not None:
                for path in ('location','rotation_euler','scale'): obj.keyframe_insert(data_path=path,frame=frame)
                if motif: motif[0].keyframe_insert(data_path='scale',frame=frame)
    apply(data['poses'])
    aim(data.get('camera'))
    scene.view_settings.view_transform = 'Standard'
    cameras = data.get('cameraFrames', [])
    for frame, poses in enumerate(data.get('frames', []), 1):
        apply(poses,frame)
        if frame <= len(cameras): aim(cameras[frame-1], frame)
    scene.frame_start = 1
    scene.frame_end = max(1,len(data.get('frames', [])))
    scene.frame_set(1)
    if state_url:
        failures = [0]
        def poll():
            if scene.name not in bpy.data.scenes: return None
            try:
                with urllib.request.urlopen(state_url, timeout=0.25) as response:
                    state = json.load(response)
                if state.get('closed'): return None
                apply(state['poses']); aim(state.get('camera')); failures[0] = 0
            except Exception:
                failures[0] += 1
                if failures[0] >= 30: return None
            return 1/15
        bpy.app.timers.register(poll, first_interval=0.1)
    print('Pattern grid created: %d tiles. Save this scene as a .blend file.' % len(cards))

visual_pattern_import(json.loads(${JSON.stringify(JSON.stringify(payload))}), ${JSON.stringify(stateUrl)})
`;
}
