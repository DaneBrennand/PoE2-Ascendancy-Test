import json, struct, numpy as np
CT={5126:np.float32,5123:np.uint16,5121:np.uint8,5125:np.uint32,5122:np.int16}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def load(path):
    b=open(path,'rb').read()
    jl=struct.unpack('<I',b[12:16])[0]; js=json.loads(b[20:20+jl]); bin_=b[20+jl+8:]
    def acc(i):
        a=js['accessors'][i]; bv=js['bufferViews'][a['bufferView']]
        off=bv.get('byteOffset',0)+a.get('byteOffset',0); n=NC[a['type']]; dt=CT[a['componentType']]
        stride=bv.get('byteStride',0); isz=np.dtype(dt).itemsize*n
        if stride and stride!=isz:
            raw=np.frombuffer(bin_,np.uint8,count=stride*a['count'],offset=off).reshape(a['count'],stride)[:,:isz].copy()
            arr=raw.view(dt).reshape(a['count'],n)
        else: arr=np.frombuffer(bin_,dt,count=a['count']*n,offset=off).reshape(a['count'],n)
        if a.get('normalized'): arr=arr.astype(np.float32)/np.iinfo(dt).max
        return arr
    return js,acc
