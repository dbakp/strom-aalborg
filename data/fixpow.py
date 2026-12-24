# pow of a negative number is undefined in shaders (NaN on Windows): wrap the base of every even power in abs
import re,glob,sys
n=0
for f in glob.glob('js/*.js'):
    s=open(f).read(); o='';i=0
    while True:
        k=s.find('pow(',i)
        if k<0: o+=s[i:]; break
        if k and (s[k-1].isalnum() or s[k-1] in '._'): o+=s[i:k+4]; i=k+4; continue
        d=1;j=k+4;c=-1
        while d and j<len(s):
            if s[j]=='(':d+=1
            elif s[j]==')':d-=1
            elif s[j]==',' and d==1:c=j
            j+=1
        base=s[k+4:c];e=s[c+1:j-1].strip()
        if e in('2.','4.','2.0','4.0') and not re.match(r'(max|abs|length|clamp)\(.*\)$',base): o+=s[i:k]+'pow(abs('; i=k+4; s=s[:c]+')'+s[c:]; n+=1; continue
        o+=s[i:k+4]; i=k+4
    open(f,'w').write(o)
print('wrapped',n)
