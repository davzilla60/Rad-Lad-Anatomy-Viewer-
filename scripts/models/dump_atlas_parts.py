import bpy,numpy as np,sys
out=sys.argv[sys.argv.index('--')+1]
dg=bpy.context.evaluated_depsgraph_get();D={}
for n in ['Maxilla.r','Maxilla.l','Sinus of frontal bone','Sinus of sphenoid bone','Anterior cells of ethmoid bone.r','Middle cells of ethmoid bone.r','Posterior cells of ethmoid bone.r','Mucosa of nasal cavity','Ethmoid bone','Inferior nasal concha bone.r','Nasal septal cartilage','Vomer','Palatine bone.r','Sphenoid bone','Frontal bone','Zygomatic bone.r']:
    o=bpy.data.objects.get(n)
    if not o: print('missing',n);continue
    m=bpy.data.meshes.new_from_object(o.evaluated_get(dg));m.transform(o.matrix_world);m.calc_loop_triangles()
    v=np.array([x.co[:] for x in m.vertices]);t=np.array([x.vertices[:] for x in m.loop_triangles])
    D[n+'|v']=v;D[n+'|t']=t;print(n,len(v),len(t),v.min(0).round(3),v.max(0).round(3))
np.savez(out,**D)
