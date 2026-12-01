FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY ["Benevolence.Shared/Benevolence.Shared.csproj", "Benevolence.Shared/"]
COPY ["Benevolence.API/Benevolence.API.csproj", "Benevolence.API/"]
RUN dotnet restore "Benevolence.API/Benevolence.API.csproj"

COPY ["Benevolence.Shared/", "Benevolence.Shared/"]
COPY ["Benevolence.API/", "Benevolence.API/"]
RUN dotnet publish "Benevolence.API/Benevolence.API.csproj" -c Release --no-restore -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "Benevolence.API.dll"]
