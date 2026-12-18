import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, ListingKind, ListingStatus, UserRole } from '../src/generated/prisma/client.js';

if(!process.env.DATABASE_URL)throw new Error('Set DATABASE_URL before seeding.');
const prisma=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
const demo=[
  {phone:'+910000000001',name:'Homekind Demo Owner',role:UserRole.OWNER,kind:ListingKind.RENT,title:'Bright 2 BHK near Indiranagar',locality:'Indiranagar',price:'38000',bedrooms:2,bathrooms:2,areaSqft:1180,image:'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1000&q=85'},
  {phone:'+910000000002',name:'Homekind Demo Broker',role:UserRole.BROKER,kind:ListingKind.RENT,title:'Quiet 1 BHK with balcony',locality:'HSR Layout',price:'24000',bedrooms:1,bathrooms:1,areaSqft:740,image:'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1000&q=85'},
  {phone:'+910000000003',name:'Homekind Demo Seller',role:UserRole.OWNER,kind:ListingKind.SALE,title:'Family home in a leafy community',locality:'Whitefield',price:'11800000',bedrooms:3,bathrooms:2,areaSqft:1560,image:'https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=1000&q=85'},
  {phone:'+910000000004',name:'Homekind Demo Broker Two',role:UserRole.BROKER,kind:ListingKind.SALE,title:'Sunlit 2 BHK, walk to the metro',locality:'Jayanagar',price:'9200000',bedrooms:2,bathrooms:2,areaSqft:1240,image:'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1000&q=85'},
];
for(const [i,item] of demo.entries()){
  const user=await prisma.user.upsert({where:{phone:item.phone},update:{phoneVerifiedAt:new Date(),brokerVerifiedAt:item.role===UserRole.BROKER?new Date():null},create:{phone:item.phone,name:item.name,role:item.role,phoneVerifiedAt:new Date(),brokerVerifiedAt:item.role===UserRole.BROKER?new Date():null}});
  const existing=await prisma.listing.findFirst({where:{ownerId:user.id,title:item.title}});
  if(!existing)await prisma.listing.create({data:{ownerId:user.id,kind:item.kind,propertyType:'Apartment',title:item.title,description:'A well-kept home with natural light and access to nearby essentials.',city:'Bengaluru',locality:item.locality,price:item.price,bedrooms:item.bedrooms,bathrooms:item.bathrooms,areaSqft:item.areaSqft,imageUrls:[item.image],status:ListingStatus.ACTIVE,lastConfirmedAt:new Date(Date.now()-i*86400000)}});
}
await prisma.$disconnect();
console.log('Seeded four demo listings.');
