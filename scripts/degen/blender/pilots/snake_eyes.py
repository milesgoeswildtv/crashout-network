"""Original facial surfaces, implant cavities, and swept hairstyle for Snake Eyes."""
from math import cos, exp, pi, sin, tau, sqrt
from random import Random
from mathutils import Euler, Vector

from geometry import boolean, box, grid, mod, oval, swept, tube
from materials import linear, surface, weather

# Height, half-width, front depth, back depth, center offset.
SKULL = (
    (.069,.028,.041,.05,.017), (.093,.104,.112,.116,.010), (.124,.148,.144,.141,.000),
    (.172,.182,.171,.160,.003), (.225,.211,.177,.174,.006), (.281,.228,.171,.187,.012),
    (.344,.225,.175,.191,.019), (.407,.214,.179,.194,.022), (.467,.219,.172,.184,.026),
    (.514,.185,.141,.157,.029), (.552,.122,.106,.123,.036), (.580,.040,.042,.053,.039),
    (.587,.002,.003,.005,.040),
)
IMPLANTS = (
    (.180,(.116,-.110,.347),(.145,-.49,-.285)),
    (.078,(-.147,-.129,.235),(.080,.33,.39)),
)


def section(z):
    i = next((i for i in range(len(SKULL)-1) if z <= SKULL[i+1][0]), len(SKULL)-2)
    points = [SKULL[max(0,i-1)], SKULL[i], SKULL[i+1], SKULL[min(len(SKULL)-1,i+2)]]
    t = (z-points[1][0]) / (points[2][0]-points[1][0])
    return [b + .5*t*(c-a + t*(2*a-5*b+4*c-d + t*(3*b-3*c+d-a)))
            for a,b,c,d in zip(*(p[1:] for p in points))]


def bump(x,z,cx,cz,sx,sz):
    return exp(-((x-cx)/sx)**2-((z-cz)/sz)**2)


def flesh(x,z):
    # Compression travels from the implants into the angry medial brow and nose.
    d = .031*bump(x,z,-.097,.340-.22*(x+.097),.068,.026)
    d -= .048*bump(x,z,-.090,.381-.42*(x+.090),.080,.029)
    d -= .029*bump(x,z,-.040,.396-.52*x,.034,.036)
    d += .013*bump(x,z,-.018,.408,.011,.044)
    d += .009*bump(x,z,.014,.403,.009,.047)
    d -= .035*bump(x,z,.008,.301,.027,.071)
    d -= .043*bump(x,z,.003,.270,.043,.024)
    d -= .013*bump(x,z,-.027,.253,.023,.021)
    d -= .024*bump(x,z,-.138,.285,.076,.040)
    d -= .023*bump(x,z,.078,.217,.065,.054)
    d -= .010*bump(x,z,-.026,.135,.059,.032)
    d += .011*bump(x,z,-.069,.198,.020,.055)
    for number,(size,(cx,_,cz),(_,turn,_)) in enumerate(IMPLANTS):
        vx,vz = x-cx,z-cz
        u = (vx*cos(turn)-vz*sin(turn))/(size*.55)
        v = (vx*sin(turn)+vz*cos(turn))/(size*.54)
        r = (u**8 + v**8)**.125
        fold = 1+.36*sin(3*u+5*v)+.16*cos(11*u-7*v)
        d -= (.031 if number==0 else .022)*exp(-((r-.94)/.20)**2)*fold
        d += .011*exp(-((r-1.28)/.11)**2)*(1+.55*cos(6*u+4*v))
        d += .021*exp(-((r-.38)/.54)**2)
    return d


def front_y(x,z):
    w,f,_,off = section(z)
    c = sqrt(max(.03,1-(x/w)**2))
    return off - c*f + flesh(x,z)*c**.72


def anatomy(m):
    rows = []
    for iy in range(145):
        z = SKULL[0][0] + (SKULL[-1][0]-SKULL[0][0])*iy/144
        width, front, back, offset = section(z)
        row = []
        for j in range(192):
            ang = tau*j/192
            x = width*sin(ang) - .013*bump(0,z,0,.127,1,.057)
            c = cos(ang)
            y = offset - c*(front if c >= 0 else back)
            y += flesh(x,z)*max(0,c)**.72
            row.append((x,y,z))
        rows.append(row)
    face = grid('Continuous asymmetric vinyl sculpt', rows, m, True, True)
    face['bake_transfer'] = True
    face['runtime_weight'] = 1.35
    # Put the continuous UV seam down the back of the scalp, away from the dice and lips.
    face['preserve_atlas_uv'] = True
    uv = face.data.uv_layers.new(name='UVMap')
    for polygon in face.data.polygons:
        angle_indices = [(face.data.loops[i].vertex_index % 192 + 96) % 192 for i in polygon.loop_indices]
        crossing = max(angle_indices) - min(angle_indices) > 96
        if len(polygon.vertices) == 4:
            for i,j in zip(polygon.loop_indices,angle_indices):
                u = (192 if crossing and j == 0 else j)/192
                v = (face.data.loops[i].vertex_index//192)/144
                uv.data[i].uv = (u,v)
        else:
            for i in polygon.loop_indices:
                j = face.data.loops[i].vertex_index % 192
                # Small endcaps are packed separately from the facial shell.
                bottom = face.data.loops[i].vertex_index < 192
                uv.data[i].uv = (.3+.026*sin(tau*j/192),(-.04 if bottom else 1.04)+.022*cos(tau*j/192))
    return face


def dice(face, dimensions, origin, rotation, pips, paints, number):
    ivory, red, ink = paints
    size = dimensions
    matrix = Euler(rotation).to_matrix()
    front = lambda x, y, z: Vector(origin) + matrix @ Vector((x,y,z))
    cutter = box(f'Implant {number} · seated pocket tool', origin,
                 (size*.973,size*.84,size*.971), None, size*.14, rotation)
    boolean(face,cutter)
    body = box(f'Implant {number} · distressed ivory casting', origin,
               (size,size*.72,size), ivory, size*.12, rotation)
    rim = box(f'Implant {number} · recessed red enamel sidewall', front(0,.004*(size/.17),0),
              (size*1.024,size*.53,size*1.021),red,size*.14,rotation)
    for idx,(u,v) in enumerate(pips):
        rad = size*(.101 if number == 1 else .086)*(1+.035*sin(idx*2.7))
        obj = oval(f'Implant {number} pip {idx+1} · milling tool',
                   front(u*size,-size*.359,v*size),(rad,rad*.73,rad),None,32,16)
        obj.rotation_euler = rotation
        boolean(body,obj)
        fill = oval(f'Implant {number} pip {idx+1} · black enamel well',
                    front(u*size,-size*.303,v*size),(rad*.86,rad*.37,rad*.86),ink,26,12)
        fill.rotation_euler = rotation
    # Worn corners cut into both the cast face and enamel carrier.
    for idx,(u,v,scale) in enumerate(((.443,.439,.079),(-.470,-.400,.060),(.494,-.312,.045))):
        cutter = oval(f'Implant {number} chipped corner {idx+1}',
                      front(u*size,-.345*size,v*size),(size*scale,size*.059,size*scale*.77),None,20,12)
        cutter.rotation_euler = rotation
        boolean(body,cutter)
    body['runtime_weight'] = 1.40
    return body, rim


def hair(mats):
    shave, hair_mat, glint = mats
    # Asymmetric shaved boundary slopes to a close nape. Only the top carries long locks.
    rows = []
    for i in range(25):
        s = i/24
        row = []
        for j in range(88):
            ang = tau*j/88
            edge = .426 + .047*cos(ang) - .033*abs(sin(ang)) + .014*sin(ang)
            z = edge + (.588-edge)*s
            width, front, back, offset = section(min(z,.586))
            c = cos(ang)
            x = (width+.0009+.0015*s)*sin(ang)
            x -= .013*bump(0,z,0,.127,1,.057)
            y = offset - (front+.0011 if c >= 0 else back+.0013)*c
            row.append((x,y,z+.0009))
        rows.append(row)
    scalp = grid('Shaved temples, faded nape and root stubble', rows, shave, True)
    uv = scalp.data.uv_layers.new(name='UVMap')
    # Use a continuous circumferential chart for the razor fade.
    for poly in scalp.data.polygons:
        j = [scalp.data.loops[i].vertex_index%88 for i in poly.loop_indices]
        for i,col in zip(poly.loop_indices,j):
            uv.data[i].uv = ((88 if col==0 and max(j)-min(j)>44 else col)/88,
                             (scalp.data.loops[i].vertex_index//88)/24)
    scalp['preserve_atlas_uv'] = True
    fade = scalp.data.color_attributes.new(name='Razor Fade',type='FLOAT_COLOR',domain='POINT')
    for vertex in scalp.data.vertices:
        s=(vertex.index//88)/24
        phase=tau*(vertex.index%88)/88
        t=min(1,max(0,(s+.067*sin(17*phase))/.37))
        fade.data[vertex.index].color=(t,t,t,1)
    nodes,links=shave.node_tree.nodes,shave.node_tree.links
    attr=nodes.new('ShaderNodeVertexColor')
    attr.layer_name='Razor Fade'
    blend=nodes.new('ShaderNodeMixRGB')
    blend.inputs[1].default_value=(*linear('aa8366'),1)
    tint=nodes.get('Bake color')
    tint.name='Stubble tint'
    blend.name='Bake color'
    links.new(attr.outputs['Color'],blend.inputs[0])
    links.new(tint.outputs[0],blend.inputs[2])
    links.new(blend.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
    # Left-to-right crown locks, with long leading hooks on the character's right.
    locks = [
        ((-.14,.100,.488),(-.221,.055,.489),(-.223,-.043,.465),(-.250,-.107,.408)),
        ((-.10,.122,.509),(-.210,.021,.540),(-.219,-.096,.502),(-.245,-.161,.453)),
        ((-.06,.095,.550),(-.171,.017,.578),(-.169,-.116,.549),(-.201,-.175,.437)),
        ((-.016,.047,.563),(-.101,-.019,.587),(-.142,-.117,.550),(-.107,-.171,.432)),
        ((.025,.078,.564),(-.026,-.015,.614),(-.085,-.112,.557),(-.043,-.165,.444)),
        ((.077,.091,.552),(.042,-.015,.607),(.013,-.118,.555),(.002,-.166,.468)),
        ((.128,.081,.534),(.098,-.025,.596),(.066,-.124,.552),(.079,-.170,.465)),
        ((.162,.063,.516),(.156,-.024,.568),(.125,-.126,.529),(.134,-.159,.465)),
        ((.176,.090,.497),(.200,.013,.542),(.178,-.088,.513),(.196,-.133,.469)),
        ((.13,.126,.503),(.202,.108,.541),(.225,.064,.509),(.246,.026,.478)),
        ((-.128,.041,.548),(-.094,.142,.566),(-.168,.194,.502),(-.167,.204,.445)),
        ((-.055,.047,.563),(-.060,.154,.576),(-.080,.218,.523),(-.100,.219,.456)),
        ((.001,.063,.569),(.016,.153,.582),(.001,.221,.517),(-.016,.223,.461)),
        ((.071,.049,.555),(.085,.141,.576),(.088,.208,.514),(.068,.220,.462)),
        ((.121,.038,.541),(.144,.116,.561),(.161,.173,.514),(.155,.192,.457)),
        ((-.100,.056,.566),(-.106,.012,.604),(-.153,-.066,.601),(-.197,-.075,.554)),
        ((.006,.050,.585),(.025,.014,.620),(-.027,-.039,.627),(-.069,-.046,.603)),
        ((.074,.065,.569),(.091,.038,.608),(.060,.050,.624),(.038,.091,.618)),
    ]
    rng = Random(311)
    for idx, controls in enumerate(locks):
        path = [Vector(p) for p in controls]
        path[1].z -= .012
        path[2].z -= rng.uniform(.010,.030)
        path[3].z -= rng.uniform(.006,.039) if idx < 10 else rng.uniform(-.002,.015)
        path[3].x += rng.uniform(-.026,.022)
        w = rng.uniform(.022,.040) if idx < 10 else rng.uniform(.020,.034)
        hair_ribbon(f'Cut lock {idx+1:02}', path, w, rng.uniform(.020,.038), hair_mat)
        for branch in range(2 if idx%3 else 3):
            # Independent shallow strands tuck into the main lock at their root.
            offset = (-1 if branch%2 else 1)*(.013+branch*.006)
            alternate = [path[0].copy(),path[1]+Vector((offset,0,.005)),
                         path[2]+Vector((offset*.79,-.019*int(idx<10),.015)),
                         path[3]+Vector((offset*1.51,rng.uniform(-.020,.023),rng.uniform(-.018,.044)))]
            hair_ribbon(f'Split lock {idx+1:02}.{branch+1}',alternate,w*rng.uniform(.36,.64),
                        rng.uniform(.010,.021), glint if idx%7==2 and branch==1 else hair_mat)


def hair_ribbon(name, path, width, height, material):
    rows=[]
    axis = Vector((0,0,1))
    for i in range(21):
        t=i/20
        point=(1-t)**3*path[0]+3*t*(1-t)**2*path[1]+3*t*t*(1-t)*path[2]+t**3*path[3]
        tangent=(1-t)**2*(path[1]-path[0])+2*t*(1-t)*(path[2]-path[1])+t*t*(path[3]-path[2])
        cross = tangent.cross(axis).normalized()
        cover = cross.cross(tangent).normalized()
        width_factor = .044 + .97*(1-t)**.76 * (.61+.64*sin(pi*t))
        row=[]
        for j in range(20):
            phase=tau*j/20
            flute=1 + .11*cos(phase*5+t*1.85) + .053*sin(phase*8-t)
            row.append(point+cross*width*width_factor*cos(phase)
                       +cover*height*width_factor*sin(phase)*flute)
        rows.append(row)
    obj=grid(name,rows,material,True,True)
    mod(obj,'SUBSURF','Editable lock surface',levels=1,render_levels=1)
    obj['runtime_weight'] = 1.18


def opening_tool(name, outline, depth):
    rows=[[(x,front_y(x,z)+d,z) for x,z in outline] for d in (-.032,depth)]
    return grid(name,rows,None,True,True)


def rim_patch(name, edge, width, offset, material):
    rows=[]
    for i,(x,z) in enumerate(edge):
        weight=.26+.74*sin(pi*i/(len(edge)-1))**.52
        row=[]
        for j in range(7):
            t=j/6
            h=z+width*weight*t
            row.append((x,front_y(x,h)-offset*weight*sin(pi*t)**.74-.0025,h))
        rows.append(row)
    obj=grid(name,rows,material)
    mod(obj,'SOLIDIFY','Soft anatomical edge',thickness=.0025)
    mod(obj,'SUBSURF','Curved crease',levels=2,render_levels=2)
    return obj


def eye_socket(face, globe, iris, ink, shade, skin, rim, hair_mat):
    top=[(-.164,.350),(-.152,.357),(-.132,.356),(-.109,.347),(-.084,.338),
         (-.062,.331),(-.042,.328),(-.027,.332)]
    bottom=[(-.164,.350),(-.152,.342),(-.132,.330),(-.108,.325),(-.084,.322),
            (-.063,.322),(-.042,.324),(-.027,.332)]
    outline=top+list(reversed(bottom[1:-1]))
    cutter=opening_tool('Continuous canthus and eye opening cutter',outline,.040)
    boolean(face,cutter)
    x,z=-.089,.338
    eyeball=oval('Recessed eye globe',(x,front_y(x,z)+.014,z),(.073,.022,.024),globe,44,23)
    eyeball.rotation_euler.y=.14
    oval('Iris · right eye turned inward',(-.071,front_y(x,z)-.009,.333),(.017,.0051,.016),iris,32,16)
    oval('Pupil',(-.067,front_y(x,z)-.013,.334),(.0075,.0035,.010),ink,24,14)
    rim_patch('Upper eyelid · compressed tarsal plane',top,.023,.009,shade)
    rim_patch('Lower eyelid · waterline to tear trough',bottom,-.017,.006,skin)
    brow=[(-.189,.396),(-.161,.401),(-.131,.391),(-.105,.376),(-.072,.361),(-.046,.354),(-.025,.359)]
    swept('Brow · descending compressed wedge',
          [((x,front_y(x,z)-.006,z),w,.0054) for (x,z),w in zip(brow,(.001,.006,.009,.010,.009,.006,.0008))],
          hair_mat,axis=(0,-1,0),subdivision=2)
    for index in range(15):
        t=index/14
        x=-.168+.132*t
        z=.396-.043*t+.008*sin(pi*t)
        tube('Individual brow ridge',[(x-.006,front_y(x,z)-.008,z-.004,.3),
             (x,front_y(x,z)-.009,z,.8),(x+.008,front_y(x,z)-.0045,z+.010,.08)],.00085,hair_mat,1)
    for offset in (-.025,-.041):
        pts=[(-.146,.351+offset),(-.131,.347+offset),(-.108,.339+offset),(-.081,.335+offset)]
        tube('Tear-trough compression',[(x,front_y(x,z)-.0016,z,.25 if i in (0,3) else .9)
             for i,(x,z) in enumerate(pts)],.0015,rim,2)


def mouth_anatomy(face, skin, lip, gum, inner, tooth):
    upper=[(-.061,.147),(-.051,.166),(-.028,.191),(.001,.207),(.026,.216),
           (.047,.205),(.062,.186),(.073,.162)]
    lower=[(-.061,.147),(-.045,.149),(-.020,.150),(.006,.152),(.029,.157),
           (.048,.162),(.063,.164),(.073,.162)]
    outline=upper+list(reversed(lower[1:-1]))
    cutter=opening_tool('Asymmetric snarl and stretched oral cavity',outline,.061)
    boolean(face,cutter)
    inner_surface=grid('Oral cavity lining',[[(x,front_y(x,z)+d,z) for x,z in outline]
                      for d in (.040,.055)],inner,True,True)
    rim_patch('Thin raised upper vermilion and Cupid bow',upper,.013,.010,lip)
    rim_patch('Tensioned lower lip and chin pad',lower,-.018,.012,skin)
    for label,edge,offset in [('Upper gingiva',upper,-.012),('Lower gingiva',lower,.009)]:
        tube(label,[(x,front_y(x,z)+.021,z+offset,.45 if i in (0,7) else 1)
                    for i,(x,z) in enumerate(edge)],.0067,gum,2)
    rng=Random(80)
    for i,(x,z,w,h) in enumerate([
        (-.042,.171,.007,.010),(-.027,.182,.008,.014),(-.011,.190,.0077,.015),
        (.006,.198,.0081,.019),(.022,.202,.0074,.020),(.038,.190,.0070,.016),(.052,.176,.0059,.015),
    ]):
        y=front_y(x,z)+.018
        tilt=rng.uniform(-.004,.004)
        swept(f'Upper tooth {i+1} · individual crown',[
             ((x,y+.004,z+.005),w*.62,.007),((x+tilt*.45,y,z+.001),w,.008),
             ((x+tilt,y-.003,z-h*.68),w*.86,.005),
             ((x+tilt,y-.002,z-h),w*.56,.0020)],tooth,14,axis=(0,-1,0),subdivision=2)
    for i,x in enumerate((-.029,-.013,.004,.021,.038,.053)):
        z=.156+.12*(x+.031)
        y=front_y(x,z)+.025
        swept(f'Lower tooth {i+1} · irregular incisal edge',[
              ((x,y+.004,z-.006),.0055,.005),((x,y,z),.0074,.006),
              ((x+.001,y-.003,z+.008),.0054,.0024)],tooth,12,axis=(0,-1,0),subdivision=2)


def build(wrapper):
    import bpy
    before = set(bpy.data.objects)
    skin = surface('cast vinyl','Vinyl · aged warm ochre','b18b70',.67,'dac19d')
    rim = surface('cast vinyl','Vinyl · bruised creases','8f503c',.62,'b87e61')
    shade = surface('cast vinyl','Vinyl · nose and eyelids','b57d58',.62,'d1a078')
    ear_void = surface('cast vinyl','Vinyl · pinna shade','8b5339')
    ivory = surface('porcelain','Dice · distressed ivory','e1c491',.74,'ad7d51')
    red = surface('enamel','Dice · chipped oxblood enamel','783029',.73,'c67254')
    ink = surface('enamel','Pips · dark wells','191215',.32)
    lip = surface('cast vinyl','Lips · burnt sienna','754339',.45,'9c6854')
    mouth = surface('rubber','Mouth · interior','260f14',.28)
    tooth = surface('porcelain','Teeth · ivory resin','ddd1ac',.31)
    globe = surface('porcelain','Sclera · warm ivory','cfaf89',.33)
    iris = surface('enamel','Iris · brown ochre','724729',.57)
    shave = surface('distressed leather','Shaved hair · stubble','30231e',.49,'73503b',grain=780)
    black = surface('satin','Hair · blue black','211b1a',.40,'4b382e')
    gleam = surface('satin','Hair · subtle ridges','372925',.37)
    gum=surface('cast vinyl','Gingiva · muted wine','70352e',.49)
    weather(skin,'vinyl','8f6651',98,.38)
    weather(shade,'vinyl','96614d',140,.35)
    weather(shave,'stubble','2d2322',480,.73)
    weather(black,'machined','231c22',240,.43)
    weather(ivory,'vinyl','a18153',127,.54)
    weather(red,'machined','432323',189,.65)
    face = anatomy(skin)
    swept('Neck · canonical rotating plug', [((0,.014,-.042),.064,.068),
          ((0,.014,-.012),.085,.078),((0,.014,.073),.102,.091),
          ((0,.017,.112),.099,.085)], skin, 24)
    # Auricle bowl and folded helix on each side.
    for side in (-1,1):
        x = side*(.220 if side>0 else .218)
        ear = oval('Ear · outer pinna',(x,-.004,.278),(.055,.041,.077),skin)
        ear.rotation_euler.y = side*.31
        cavity = oval('Ear · concha recess tool',(x+side*.015,-.045,.286),(.034,.023,.049),None)
        boolean(ear,cavity)
        oval('Ear · warm concha floor',(x+side*.013,-.030,.283),(.029,.012,.041),ear_void)
        tube('Ear · antihelix',[(x-side*.012,-.044,.252),(x+side*.006,-.054,.266),
             (x+side*.010,-.055,.291),(x+side*.025,-.042,.308)],.006,skin)
    for i,(size,origin,rotation) in enumerate(IMPLANTS,1):
        pip_layout=[(-.25,.25),(.25,.25),(0,0),(-.25,-.25),(.25,-.25)] if i==1 else [(-.25,.25),(0,0),(.25,-.25)]
        dice(face,size,origin,rotation,pip_layout,(ivory,red,ink),i)
    eye_socket(face,globe,iris,ink,shade,skin,rim,black)
    for x,z in ((-.021,.259),(.025,.266)):
        y=front_y(x,z)
        nostril=oval('Nostril pocket cutter',(x,y-.004,z),(.012,.013,.0068),None,32,16)
        nostril.rotation_euler.x=.55
        boolean(face,nostril)
        oval('Nostril liner',(x,y+.005,z),(.009,.009,.0048),rim)
    mouth_anatomy(face,skin,lip,gum,mouth,tooth)
    creases = [
        [(.025,.395),(.055,.431),(.096,.475)], [(.037,.408),(.064,.449),(.112,.481)],
        [(.151,.452),(.184,.413),(.205,.368)], [(.170,.257),(.154,.228),(.131,.210)],
        [(.186,.269),(.184,.243),(.169,.220)], [(-.200,.246),(-.193,.214),(-.167,.194)],
        [(-.178,.203),(-.158,.185),(-.142,.174)], [(-.043,.369),(-.032,.353),(-.020,.346)],
        [(-.044,.361),(-.031,.339),(-.020,.331)], [(-.052,.296),(-.041,.280),(-.023,.277)],
        [(-.018,.438),(-.012,.414),(-.007,.387)], [(.012,.434),(.020,.410),(.033,.393)],
        [(-.060,.142),(-.073,.135),(-.085,.118)], [(.070,.168),(.084,.159),(.093,.145)],
    ]
    for index,path in enumerate(creases):
        pts=[(x,front_y(x,z)-.001,z,(.12,.81,.11)[i]) for i,(x,z) in enumerate(path)]
        tube('Healed compression crease',pts,.0013 if index%4 else .0019,rim,2)
        if index%3!=2:
            tube('Gathered skin ridge',[(x+.006,y+.001,z+.004,w) for x,y,z,w in pts],.0027,skin,2)
    hair((shave,black,gleam))
    for obj in set(bpy.data.objects) - before:
        if not obj.parent:
            obj.parent = wrapper
