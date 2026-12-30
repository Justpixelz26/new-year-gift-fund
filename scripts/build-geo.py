"""Builds the region map and midnight schedule from open data. Run again if tzdata changes before New Year.
Usage: pip install tzdata pillow numpy; python scripts/build-geo.py path/to/combined.json
Sources: IANA tzdata (public domain), timezone-boundary-builder (ODbL, (c) OpenStreetMap contributors)."""
import json,sys,datetime as d,tzdata
from zoneinfo import ZoneInfo,reset_tzpath
from PIL import Image,ImageDraw
import numpy as np
reset_tzpath([])
UTC=d.timezone.utc; YEAR=2027
g=json.load(open(sys.argv[1]))
zones=sorted({f['properties']['tzid'] for f in g['features']})
mid={}
for t in zones: mid.setdefault(int(d.datetime(YEAR,1,1,tzinfo=ZoneInfo(t)).timestamp()),[]).append(t)
# lead place, short description of who else shares the midnight
LEAD=[("Kiritimati","Kiribati's Line Islands"),("Chatham Islands","Aotearoa New Zealand's far east"),("Auckland","New Zealand, Samoa and Tonga"),("Suva","Fiji, Kamchatka and the Marshall Islands"),("Sydney","Sydney, Melbourne and Magadan"),("Adelaide","South Australia"),("Brisbane","Queensland, Papua New Guinea and Vladivostok"),("Darwin","Australia's Northern Territory"),("Tokyo","Japan, Korea and Palau"),("Eucla","the Nullarbor coast of Western Australia"),("Shanghai","China, Singapore, the Philippines and Perth"),("Bangkok","Thailand, Vietnam and Jakarta"),("Yangon","Myanmar"),("Dhaka","Bangladesh, Bhutan and Omsk"),("Kathmandu","Nepal"),("Mumbai","India and Sri Lanka"),("Karachi","Pakistan, Uzbekistan and Kazakhstan"),("Kabul","Afghanistan"),("Dubai","the UAE, Georgia and Mauritius"),("Tehran","Iran"),("Istanbul","Türkiye, Moscow, Riyadh and Nairobi"),("Cairo","Egypt, Greece, Ukraine and South Africa"),("Paris","Central Europe, Nigeria and Algeria"),("London","the UK, Ireland, Portugal, Ghana and Morocco"),("Praia","Cabo Verde and the Azores"),("Nuuk","Greenland and Fernando de Noronha"),("Rio de Janeiro","Brazil, Argentina, Chile and Uruguay"),("St. John's","Newfoundland"),("San Juan","Puerto Rico, Venezuela, Bolivia and Halifax"),("New York","the US East Coast, Toronto, Colombia and Peru"),("Mexico City","Mexico, Chicago and Central America"),("Denver","the Rockies, Phoenix and Vancouver"),("Los Angeles","California, Seattle and Tijuana"),("Anchorage","Alaska and the Gambier Islands"),("Marquesas Islands","French Polynesia's northern islands"),("Honolulu","Hawaii, Tahiti and the Cook Islands"),("Pago Pago","American Samoa, Niue and Midway")]
assert len(LEAD)==len(mid)
C="""Kiritimati|1.98|-157.36|Pacific/Kiritimati
Chatham Islands|-43.95|-176.56|Pacific/Chatham
Auckland|-36.85|174.76|Pacific/Auckland
Wellington|-41.29|174.78|Pacific/Auckland
Apia|-13.83|-171.76|Pacific/Apia
Nuku'alofa|-21.14|-175.20|Pacific/Tongatapu
Suva|-18.14|178.44|Pacific/Fiji
Petropavlovsk-Kamchatsky|53.04|158.65|Asia/Kamchatka
Majuro|7.09|171.38|Pacific/Majuro
Sydney|-33.87|151.21|Australia/Sydney
Melbourne|-37.81|144.96|Australia/Melbourne
Hobart|-42.88|147.33|Australia/Hobart
Magadan|59.56|150.80|Asia/Magadan
Noumea|-22.27|166.45|Pacific/Noumea
Adelaide|-34.93|138.60|Australia/Adelaide
Brisbane|-27.47|153.03|Australia/Brisbane
Port Moresby|-9.44|147.18|Pacific/Port_Moresby
Vladivostok|43.12|131.89|Asia/Vladivostok
Guam|13.44|144.79|Pacific/Guam
Darwin|-12.46|130.84|Australia/Darwin
Tokyo|35.68|139.69|Asia/Tokyo
Seoul|37.57|126.98|Asia/Seoul
Osaka|34.69|135.50|Asia/Tokyo
Yakutsk|62.03|129.73|Asia/Yakutsk
Eucla|-31.68|128.88|Australia/Eucla
Shanghai|31.23|121.47|Asia/Shanghai
Beijing|39.90|116.40|Asia/Shanghai
Hong Kong|22.32|114.17|Asia/Hong_Kong
Singapore|1.35|103.82|Asia/Singapore
Manila|14.60|120.98|Asia/Manila
Taipei|25.03|121.57|Asia/Taipei
Perth|-31.95|115.86|Australia/Perth
Bangkok|13.76|100.50|Asia/Bangkok
Hanoi|21.03|105.85|Asia/Bangkok
Jakarta|-6.21|106.85|Asia/Jakarta
Novosibirsk|55.03|82.92|Asia/Novosibirsk
Yangon|16.87|96.20|Asia/Yangon
Dhaka|23.81|90.41|Asia/Dhaka
Thimphu|27.47|89.64|Asia/Thimphu
Omsk|54.99|73.37|Asia/Omsk
Kathmandu|27.72|85.32|Asia/Kathmandu
Mumbai|19.08|72.88|Asia/Kolkata
Delhi|28.61|77.21|Asia/Kolkata
Bengaluru|12.97|77.59|Asia/Kolkata
Colombo|6.93|79.86|Asia/Colombo
Karachi|24.86|67.00|Asia/Karachi
Tashkent|41.30|69.24|Asia/Tashkent
Almaty|43.24|76.89|Asia/Almaty
Kabul|34.56|69.21|Asia/Kabul
Dubai|25.20|55.27|Asia/Dubai
Tbilisi|41.72|44.83|Asia/Tbilisi
Port Louis|-20.16|57.50|Indian/Mauritius
Tehran|35.69|51.39|Asia/Tehran
Istanbul|41.01|28.98|Europe/Istanbul
Moscow|55.76|37.62|Europe/Moscow
Riyadh|24.71|46.68|Asia/Riyadh
Nairobi|-1.29|36.82|Africa/Nairobi
Cairo|30.04|31.24|Africa/Cairo
Athens|37.98|23.73|Europe/Athens
Kyiv|50.45|30.52|Europe/Kyiv
Cape Town|-33.92|18.42|Africa/Johannesburg
Johannesburg|-26.20|28.05|Africa/Johannesburg
Paris|48.86|2.35|Europe/Paris
Berlin|52.52|13.40|Europe/Berlin
Madrid|40.42|-3.70|Europe/Madrid
Rome|41.90|12.50|Europe/Rome
Lagos|6.52|3.38|Africa/Lagos
London|51.51|-0.13|Europe/London
Lisbon|38.72|-9.14|Europe/Lisbon
Reykjavik|64.15|-21.94|Atlantic/Reykjavik
Accra|5.60|-0.19|Africa/Accra
Casablanca|33.57|-7.59|Africa/Casablanca
Praia|14.93|-23.51|Atlantic/Cape_Verde
Ponta Delgada|37.74|-25.67|Atlantic/Azores
Nuuk|64.18|-51.69|America/Nuuk
Rio de Janeiro|-22.91|-43.17|America/Sao_Paulo
Sao Paulo|-23.55|-46.63|America/Sao_Paulo
Buenos Aires|-34.60|-58.38|America/Argentina/Buenos_Aires
Santiago|-33.45|-70.67|America/Santiago
St. John's|47.56|-52.71|America/St_Johns
San Juan|18.47|-66.11|America/Puerto_Rico
Caracas|10.48|-66.90|America/Caracas
Halifax|44.65|-63.57|America/Halifax
La Paz|-16.49|-68.12|America/La_Paz
New York|40.71|-74.01|America/New_York
Toronto|43.65|-79.38|America/Toronto
Miami|25.76|-80.19|America/New_York
Bogota|4.71|-74.07|America/Bogota
Lima|-12.05|-77.04|America/Lima
Mexico City|19.43|-99.13|America/Mexico_City
Chicago|41.88|-87.63|America/Chicago
Guatemala City|14.63|-90.51|America/Guatemala
Denver|39.74|-104.99|America/Denver
Phoenix|33.45|-112.07|America/Phoenix
Vancouver|49.28|-123.12|America/Vancouver
Los Angeles|34.05|-118.24|America/Los_Angeles
Seattle|47.61|-122.33|America/Los_Angeles
Las Vegas|36.17|-115.14|America/Los_Angeles
Anchorage|61.22|-149.90|America/Anchorage
Marquesas Islands|-8.91|-140.10|Pacific/Marquesas
Honolulu|21.31|-157.86|Pacific/Honolulu
Papeete|-17.53|-149.57|Pacific/Tahiti
Rarotonga|-21.21|-159.78|Pacific/Rarotonga
Pago Pago|-14.28|-170.70|Pacific/Pago_Pago"""
def offsets(tz):
    """UTC offset in seconds now, then every change up to 2029, so clocks don't depend on the visitor's browser data."""
    z=ZoneInfo(tz);t=int(d.datetime(2026,12,1,tzinfo=UTC).timestamp());end=int(d.datetime(2029,1,1,tzinfo=UTC).timestamp())
    off=lambda s:int(d.datetime.fromtimestamp(s,z).utcoffset().total_seconds())
    out=[[0,off(t)]]
    while t<end:
        n=t+86400
        if off(n)!=off(t):
            a,b=t,n
            while b-a>1:
                m=(a+b)//2
                if off(m)==off(t):a=m
                else:b=m
            out.append([b,off(b)])
        t=n
    return out
moments=sorted(mid);zm={t:i for i,k in enumerate(moments) for t in mid[k]}
cities=[]
for l in C.split('\n'):
    n,la,lo,tz=l.split('|');at=int(d.datetime(YEAR,1,1,tzinfo=ZoneInfo(tz)).timestamp())
    cities.append(dict(name={'Sao Paulo':'São Paulo','Bogota':'Bogotá','Noumea':'Nouméa','Kiritimati':'Kiritimati'}.get(n,n),lat=float(la),lng=float(lo),tz=tz,moment=moments.index(at),off=offsets(tz)))
out=[]
for i,k in enumerate(moments):
    lead=next(c for c in cities if c['name']==LEAD[i][0]);assert lead['moment']==i,LEAD[i]
    out.append(dict(id=i,at=k,lead=lead['name'],also=LEAD[i][1],lat=lead['lat'],lng=lead['lng'],zones=[zones.index(t) for t in mid[k]]))
json.dump(dict(year=YEAR,tzdata=tzdata.IANA_VERSION,boundaries='2026c',zones=zones,moments=out,cities=cities),open('src/data/midnights.json','w'),ensure_ascii=False,separators=(',',':'))
W,H=4096,2048
mom=np.zeros((H,W),np.uint8);zid=np.zeros((H,W),np.uint16)
px=lambda r:[((x+180)/360*W,(90-y)/180*H) for x,y,*_ in r]
feats=sorted(g['features'],key=lambda f:-len(json.dumps(f['geometry']['coordinates'][0])))
for f in feats:
    t=f['properties']['tzid'];geo=f['geometry'];polys=geo['coordinates'] if geo['type']=='MultiPolygon' else [geo['coordinates']]
    im=Image.new('1',(W,H));dr=ImageDraw.Draw(im)
    for p in polys:
        dr.polygon(px(p[0]),fill=1,outline=1)
        for h in p[1:]:
            if len(h)>3: dr.polygon(px(h),fill=0)
    a=np.asarray(im);mom[a]=zm[t]+1;zid[a]=zones.index(t)+1
Image.fromarray(np.dstack([mom,(zid>>8).astype(np.uint8),(zid&255).astype(np.uint8)]),'RGB').save('public/tex/zones.png',optimize=True)
print(len(zones),'zones',len(moments),'midnights',len(cities),'cities')
